import { hapticError, hapticSuccess } from "@/lib/haptics";
import {
  SecretSantaDetailHero,
  SecretSantaGiftSuggestions,
  SecretSantaLaunchCard,
  SecretSantaPeopleSection,
  SecretSantaReceiverCard,
  SecretSantaRevealCard,
} from "@/components/secret-santa/secret-santa-detail-sections";
import { SecretSantaCreateEditSheet } from "@/components/secret-santa/sheets/secret-santa-create-edit-sheet";
import { SecretSantaInviteSheet } from "@/components/secret-santa/sheets/secret-santa-invite-sheet";
import { SecretSantaLaunchSheet } from "@/components/secret-santa/sheets/secret-santa-launch-sheet";
import { SecretSantaLaunchCelebration } from "@/components/secret-santa/secret-santa-launch-celebration";
import { type SecretSantaExclusionSelection } from "@/components/secret-santa/secret-santa-exclusions";
import { InlineState } from "@/components/shared/inline-state";
import {
  ActionBottomSheetConfirm,
  ActionBottomSheetMessage,
  type ActionBottomSheetMessagePayload,
} from "@/components/ui/action-bottom-sheet";
import { FloatingBackButton } from "@/components/ui/floating-back-button";
import { HeroStatusBar } from "@/components/ui/hero-status-bar";
import { StatusBarScrim } from "@/components/ui/status-bar-scrim";
import { useScrollChrome } from "@/hooks/use-scroll-chrome";
import { isNotFoundError } from "@/lib/errors";
import { useContentLayout, useFloatingBackButtonContentPadding } from "@/lib/layout";
import {
  useDeleteSecretSantaEvent,
  useLeaveSecretSantaEvent,
  useRemoveSecretSantaInvite,
  useRemoveSecretSantaParticipant,
  useSecretSantaDetails,
} from "@/hooks/use-secret-santa";
import { useSecretSantaRevealed } from "@/hooks/use-secret-santa-revealed";
import { useCurrentUserId } from "@/hooks/use-user";
import {
  MIN_PARTICIPANTS_TO_LAUNCH,
  buildSecretSantaJoinUrl,
  getSecretSantaPersonName,
} from "@/lib/secret-santa";
import type {
  SecretSantaPendingInvite,
  SecretSantaPerson,
} from "@wishlist/backend/types/secret-santa";
import * as Clipboard from "expo-clipboard";
import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { useGT } from "gt-react-native";
import * as React from "react";
import { ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { DetailSkeleton } from "@/components/ui/list-skeletons";

type SheetState = "edit" | "invite" | "launch" | "delete" | "leave" | null;

type RemoveTarget = {
  kind: "participant" | "invite";
  id: string;
  name: string;
};

export default function SecretSantaDetailScreen() {
  const t = useGT();
  const router = useRouter();
  const params = useLocalSearchParams<{ id?: string }>();
  const eventId = String(params.id ?? "");
  const insets = useSafeAreaInsets();
  const paddingBottom = useFloatingBackButtonContentPadding();
  // Until the hero is measured the scrim stays away, so it can't cut across it.
  const [heroHeight, setHeroHeight] = React.useState(Number.POSITIVE_INFINITY);
  const { backButtonHidden, onScroll, scrimVisible } = useScrollChrome(heroHeight - insets.top);
  const { data: currentUserId = "" } = useCurrentUserId();
  const detailsQuery = useSecretSantaDetails(eventId);
  const removeParticipant = useRemoveSecretSantaParticipant();
  const removeInvite = useRemoveSecretSantaInvite();
  const leaveEvent = useLeaveSecretSantaEvent();
  const deleteEvent = useDeleteSecretSantaEvent();
  const [sheet, setSheet] = React.useState<SheetState>(null);
  const [exclusions, setExclusions] = React.useState<SecretSantaExclusionSelection>({});
  React.useEffect(() => setExclusions({}), [eventId]);
  const [removeTarget, setRemoveTarget] = React.useState<RemoveTarget | null>(null);
  const [message, setMessage] = React.useState<ActionBottomSheetMessagePayload | null>(null);
  const { revealed, markRevealed } = useSecretSantaRevealed(eventId);
  const [celebrating, setCelebrating] = React.useState(false);

  const { contentWidth, contentStyle } = useContentLayout({ maxWidth: 900 });
  const data = detailsQuery.data;
  const isOwner = Boolean(currentUserId && data?.owner_id === currentUserId);
  const isStarted = Boolean(data?.is_started);
  const participants = data?.participants ?? [];
  const canLeave =
    !isOwner && !isStarted && participants.some((person) => person.id === currentUserId);
  const pendingInvites = data?.pending_invites ?? [];
  // Pending invites are listed only to the owner before the draw, so the hero
  // counts exactly the people the list below shows.
  const listsPendingInvites = isOwner && !isStarted;
  const totalPeople = participants.length + (listsPendingInvites ? pendingInvites.length : 0);
  const activeExclusions = React.useMemo<SecretSantaExclusionSelection>(() => {
    const ids = new Set(data?.participants.map((person) => person.id) ?? []);
    return Object.fromEntries(
      Object.entries(exclusions)
        .filter(([id]) => ids.has(id))
        .map(([id, excluded]) => [id, new Set([...excluded].filter((other) => ids.has(other)))]),
    );
  }, [exclusions, data?.participants]);
  const exclusionList = React.useMemo(
    () =>
      Object.entries(activeExclusions)
        .filter(([, excluded]) => excluded.size > 0)
        .map(([user_id, excluded]) => ({ user_id, excluded_ids: [...excluded] })),
    [activeExclusions],
  );
  const canLaunch =
    pendingInvites.length === 0 && participants.length >= MIN_PARTICIPANTS_TO_LAUNCH;

  function handleLeave() {
    if (!canLeave) return;

    leaveEvent.mutate(eventId, {
      onSuccess: () => {
        setSheet(null);
        router.replace("/secret-santa" as never);
      },
      onError: () => {
        setSheet(null);
        setMessage({
          title: t("Couldn't leave Secret Santa"),
          message: t("Refresh the event and try again."),
        });
      },
    });
  }

  async function copyInviteLink() {
    if (!eventId) return;

    try {
      await Clipboard.setStringAsync(buildSecretSantaJoinUrl(eventId));
      hapticSuccess();
      setMessage({ title: t("Link copied"), message: t("Invite link copied to clipboard.") });
    } catch {
      hapticError();
      setMessage({ title: t("Copy failed"), message: t("Failed to copy invite link.") });
    }
  }

  function requestRemove(person: SecretSantaPerson | SecretSantaPendingInvite) {
    setRemoveTarget(
      "invite_id" in person
        ? { kind: "invite", id: person.invite_id, name: getSecretSantaPersonName(person, t) }
        : { kind: "participant", id: person.id, name: getSecretSantaPersonName(person, t) },
    );
  }

  function handleRemoveConfirm() {
    if (!removeTarget) return;

    const callbacks = {
      onSuccess: () => setRemoveTarget(null),
      onError: (error: Error) => {
        setRemoveTarget(null);
        setMessage({ title: t("Remove failed"), message: error.message });
      },
    };

    if (removeTarget.kind === "invite") {
      removeInvite.mutate({ eventId, inviteId: removeTarget.id }, callbacks);
    } else {
      removeParticipant.mutate({ eventId, userId: removeTarget.id }, callbacks);
    }
  }

  function handleDelete() {
    if (!eventId) return;

    deleteEvent.mutate(eventId, {
      onSuccess: () => {
        setSheet(null);
        router.replace("/secret-santa" as never);
      },
      onError: (error) => {
        setMessage({ title: t("Delete failed"), message: error.message });
      },
    });
  }

  return (
    <>
      <Stack.Screen options={{ title: data?.name ?? t("Secret Santa") }} />
      <View className="flex-1 bg-bg">
        <ScrollView
          className="flex-1"
          contentContainerStyle={{ paddingBottom }}
          onScroll={onScroll}
          scrollEventThrottle={16}
        >
          <View className="gap-5 bg-bg">
            {detailsQuery.isLoading ? (
              <View style={[contentStyle, { marginTop: insets.top + 20 }]}>
                <DetailSkeleton width={contentWidth} />
              </View>
            ) : null}

            {!eventId || detailsQuery.isError ? (
              <View style={[contentStyle, { marginTop: insets.top + 20 }]}>
                {!eventId || isNotFoundError(detailsQuery.error) ? (
                  <InlineState
                    mascot="magnifying-glass"
                    message={t("This Secret Santa event doesn't exist or you're not in it.")}
                  />
                ) : (
                  <InlineState
                    message={t("Couldn't load this Secret Santa event. Check your connection.")}
                    onRetry={() => void detailsQuery.refetch()}
                  />
                )}
              </View>
            ) : null}

            {data ? (
              <>
                <View onLayout={(event) => setHeroHeight(event.nativeEvent.layout.height)}>
                  <SecretSantaDetailHero
                    event={data}
                    totalPeople={totalPeople}
                    isOwner={isOwner}
                    onCopyLink={copyInviteLink}
                    onEdit={() => setSheet("edit")}
                    onDelete={() => setSheet("delete")}
                    onLeave={canLeave ? () => setSheet("leave") : undefined}
                  />
                </View>

                <View className="gap-5" style={contentStyle}>
                  {isStarted ? (
                    <>
                      {data.my_receiver && !revealed ? (
                        <SecretSantaRevealCard
                          participants={participants}
                          revealing={celebrating}
                          onReveal={() => setCelebrating(true)}
                        />
                      ) : (
                        <>
                          {data.my_receiver ? (
                            <SecretSantaReceiverCard
                              eventId={data.id}
                              receiver={data.my_receiver}
                            />
                          ) : null}
                          <SecretSantaGiftSuggestions
                            receiverId={data.my_receiver?.id}
                            budget={data.budget}
                            currency={data.currency}
                          />
                        </>
                      )}
                      <SecretSantaPeopleSection
                        title={t("Participants")}
                        emptyText={t("No participants have accepted yet.")}
                        emptyMascot="sad-alone"
                        people={participants}
                        ownerId={data.owner_id ?? undefined}
                      />
                    </>
                  ) : isOwner ? (
                    <>
                      <SecretSantaLaunchCard
                        canLaunch={canLaunch}
                        pendingInvitesCount={pendingInvites.length}
                        participantsCount={participants.length}
                        onLaunch={() => setSheet("launch")}
                        onInvite={() => setSheet("invite")}
                      />
                      <SecretSantaPeopleSection
                        title={t("People")}
                        emptyText={t("No one has joined yet. Invite friends to get started.")}
                        emptyMascot="sad-alone"
                        people={[...participants, ...pendingInvites]}
                        ownerId={data.owner_id ?? undefined}
                        onRemove={requestRemove}
                        exclusions={activeExclusions}
                        onExclusionsChange={setExclusions}
                      />
                    </>
                  ) : (
                    <SecretSantaPeopleSection
                      title={t("Participants")}
                      emptyText={t("No participants have accepted yet.")}
                      emptyMascot="sad-alone"
                      people={participants}
                      ownerId={data.owner_id ?? undefined}
                    />
                  )}
                </View>
              </>
            ) : null}
          </View>
        </ScrollView>

        {data ? <HeroStatusBar active={!scrimVisible} /> : null}
        <StatusBarScrim visible={scrimVisible} />
        <FloatingBackButton scrolledAway={backButtonHidden} />
      </View>

      {data ? (
        <>
          <SecretSantaCreateEditSheet
            mode="edit"
            open={sheet === "edit"}
            event={data}
            onOpenChange={(open) => {
              if (!open) setSheet(null);
            }}
          />
          <SecretSantaInviteSheet
            open={sheet === "invite"}
            eventId={eventId}
            eventName={data.name}
            excludedUserIds={[
              ...participants.map((person) => person.id),
              ...pendingInvites.map((person) => person.id),
            ]}
            onOpenChange={(open) => {
              if (!open) setSheet(null);
            }}
            onInvited={() =>
              setMessage({
                title: t("Invites sent"),
                message: t("Your friends will get a notification to join."),
              })
            }
          />
          <SecretSantaLaunchSheet
            open={sheet === "launch"}
            eventId={eventId}
            participants={participants}
            exclusionList={exclusionList}
            onOpenChange={(open) => {
              if (!open) setSheet(null);
            }}
            onLaunched={() => setCelebrating(true)}
          />
          {celebrating ? (
            <SecretSantaLaunchCelebration
              participants={participants}
              receiver={data.my_receiver}
              onReveal={() => {
                // Launched, but the match has not loaded: keep the reveal for when it does.
                if (data.my_receiver) markRevealed();
              }}
              onClose={() => setCelebrating(false)}
            />
          ) : null}
          <ActionBottomSheetConfirm
            open={sheet === "delete"}
            title={t("Delete Event")}
            message={t(
              "Are you sure you want to delete this Secret Santa event? This action cannot be undone.",
            )}
            confirmLabel={t("Delete Event")}
            tone="destructive"
            isPending={deleteEvent.isPending}
            onClose={() => setSheet(null)}
            onConfirm={handleDelete}
          />
          <ActionBottomSheetConfirm
            open={sheet === "leave"}
            title={t("Leave event")}
            message={t("Leave this Secret Santa event?")}
            confirmLabel={t("Leave event")}
            tone="destructive"
            isPending={leaveEvent.isPending}
            onClose={() => setSheet(null)}
            onConfirm={handleLeave}
          />
          <ActionBottomSheetConfirm
            open={Boolean(removeTarget)}
            title={removeTarget?.kind === "invite" ? t("Remove invite") : t("Remove participant")}
            message={t("Remove {name} from this Secret Santa?", {
              name: removeTarget?.name ?? "",
            })}
            confirmLabel={t("Remove")}
            tone="destructive"
            isPending={removeParticipant.isPending || removeInvite.isPending}
            onClose={() => setRemoveTarget(null)}
            onConfirm={handleRemoveConfirm}
          />
        </>
      ) : null}
      <ActionBottomSheetMessage message={message} onClose={() => setMessage(null)} />
    </>
  );
}
