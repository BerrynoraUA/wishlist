"use client";

import { useGT } from "gt-next";
import Link from "next/link";
import { useRouter, useParams } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { SecretSantaPageShell } from "@/app/secret-santa/components/secret-santa-page-shell/SecretSantaPageShell";
import { SecretSantaDetailHero } from "@/app/secret-santa/components/detail/secret-santa-detail-hero/SecretSantaDetailHero";
import { SecretSantaLaunchCard } from "@/app/secret-santa/components/detail/secret-santa-launch-card/SecretSantaLaunchCard";
import { LaunchSecretSantaModal } from "@/app/secret-santa/components/detail/launch-secret-santa-modal/LaunchSecretSantaModal";
import { SecretSantaPeopleSection } from "@/app/secret-santa/components/detail/secret-santa-people-section/SecretSantaPeopleSection";
import { SecretSantaReceiverCard } from "@/app/secret-santa/components/detail/secret-santa-receiver-card/SecretSantaReceiverCard";
import { SecretSantaRevealCard } from "@/app/secret-santa/components/detail/secret-santa-reveal-card/SecretSantaRevealCard";
import { SecretSantaRevealOverlay } from "@/app/secret-santa/components/detail/secret-santa-reveal-overlay/SecretSantaRevealOverlay";
import { SecretSantaGiftSuggestions } from "@/app/secret-santa/components/detail/secret-santa-gift-suggestions/SecretSantaGiftSuggestions";
import { EditSecretSantaModal } from "@/app/secret-santa/components/edit-secret-santa-modal/EditSecretSantaModal";
import { DeleteConfirmModal } from "@/components/ui/DeleteConfirmModal/DeleteConfirmModal";
import {
  useDeleteSecretSantaEvent,
  useLeaveSecretSantaEvent,
  useRemoveSecretSantaInvite,
  useRemoveSecretSantaParticipant,
  useRevealSecretSantaMatch,
} from "@/hooks/use-secret-santa";
import { getAccentFromId } from "@/app/secret-santa/helpers";
import { useSecretSantaDetailPage } from "@/app/secret-santa/hooks/use-secret-santa-detail-page";
import styles from "./SecretSantaDetailPage.module.scss";

export default function SecretSantaDetailPage() {
  const t = useGT();
  const params = useParams();
  const router = useRouter();
  const eventId = params.id as string;

  const {
    data,
    isLoading,
    isError,
    peopleParticipants,
    peoplePending,
    participants,
    pendingInvites,
    totalPeople,
    canLaunch,
    isOwner,
    isStarted,
    launchOpen,
    setLaunchOpen,
    editOpen,
    setEditOpen,
    deleteOpen,
    setDeleteOpen,
    copied,
    handleCopyLink,
    canLeave,
  } = useSecretSantaDetailPage(eventId);

  const removeParticipant = useRemoveSecretSantaParticipant();
  const removeInvite = useRemoveSecretSantaInvite();
  const deleteEvent = useDeleteSecretSantaEvent();
  const leaveEvent = useLeaveSecretSantaEvent();
  const [leaveOpen, setLeaveOpen] = useState(false);
  const revealMatch = useRevealSecretSantaMatch(eventId);
  const matchRef = useRef<HTMLElement>(null);
  const [revealing, setRevealing] = useState(false);

  if (isLoading) {
    return null;
  }

  if (isError || !data) {
    return (
      <SecretSantaPageShell>
        <p className={styles.message}>
          {t("Failed to load Secret Santa event.", {
            $id: "secretSanta.detail.loadError",
          })}
        </p>
      </SecretSantaPageShell>
    );
  }

  const participantsSection = (
    <SecretSantaPeopleSection
      title={t("Participants", { $id: "secretSanta.detail.participantsTitle" })}
      description={t("Everyone in the event can see accepted participants.", {
        $id: "secretSanta.detail.participantsDescription",
      })}
      emptyText={t("No participants have accepted yet.", {
        $id: "secretSanta.detail.participantsEmpty",
      })}
      emptyMascot="sad-alone"
      people={peopleParticipants}
      onRemove={
        isOwner && !isStarted
          ? (userId) => removeParticipant.mutate({ eventId, userId })
          : undefined
      }
      removeLabel={t("Remove participant", {
        $id: "secretSanta.detail.removeParticipant",
      })}
    />
  );

  return (
    <SecretSantaPageShell>
      <div className={styles.shell}>
        <Link href="/secret-santa" className={styles.backLink}>
          <ArrowLeft size={15} />
          <span>{t("Back to events", { $id: "secretSanta.detail.backToEvents" })}</span>
        </Link>

        <SecretSantaDetailHero
          event={data}
          accent={getAccentFromId(data.id)}
          isOwner={isOwner}
          totalPeople={totalPeople}
          copied={copied}
          onCopyLink={handleCopyLink}
          onEdit={isOwner ? () => setEditOpen(true) : undefined}
          onDelete={isOwner ? () => setDeleteOpen(true) : undefined}
          onLeave={canLeave ? () => setLeaveOpen(true) : undefined}
        />

        <div className={styles.layout}>
          {isStarted && data.my_receiver && !data.match_revealed ? (
            <div className={styles.startedLayout}>
              <SecretSantaRevealCard
                participants={participants}
                revealing={revealing}
                onReveal={() => setRevealing(true)}
              />
              {participantsSection}
            </div>
          ) : isStarted ? (
            <div className={styles.startedLayout}>
              <div className={styles.startedTopRow}>
                <div className={styles.startedMainColumn}>{participantsSection}</div>

                {data.my_receiver && (
                  <aside ref={matchRef} tabIndex={-1} className={styles.startedSidebar}>
                    <SecretSantaReceiverCard receiver={data.my_receiver} />
                  </aside>
                )}
              </div>

              <div className={styles.startedItemsRow}>
                <SecretSantaGiftSuggestions
                  budget={data.budget}
                  currency={data.currency}
                  receiverId={data.my_receiver?.id}
                />
              </div>
            </div>
          ) : isOwner ? (
            <div className={styles.ownerLayout}>
              <div className={styles.mainColumn}>
                {participantsSection}

                <SecretSantaPeopleSection
                  title={t("Pending invites", {
                    $id: "secretSanta.detail.pendingTitle",
                  })}
                  description={t("These people still need to accept the invite.", {
                    $id: "secretSanta.detail.pendingDescription",
                  })}
                  emptyText={t("No pending invites.", {
                    $id: "secretSanta.detail.pendingEmpty",
                  })}
                  people={peoplePending}
                  onRemove={(inviteId) => removeInvite.mutate({ eventId, inviteId })}
                  removeLabel={t("Remove invite", {
                    $id: "secretSanta.detail.removeInvite",
                  })}
                />
              </div>

              <aside className={styles.sidebarColumn}>
                <SecretSantaLaunchCard
                  canLaunch={canLaunch}
                  pendingInvitesCount={pendingInvites.length}
                  participantsCount={participants.length}
                  onLaunch={() => setLaunchOpen(true)}
                />
              </aside>
            </div>
          ) : (
            <div className={styles.topRow}>{participantsSection}</div>
          )}
        </div>

        <LaunchSecretSantaModal
          open={launchOpen}
          onClose={() => setLaunchOpen(false)}
          onLaunched={() => setRevealing(true)}
          eventId={eventId}
          participants={participants}
        />

        {revealing && isStarted && data.my_receiver ? (
          <SecretSantaRevealOverlay
            participants={participants}
            receiver={data.my_receiver}
            onReveal={() => revealMatch.mutate()}
            onClose={() => {
              setRevealing(false);
              // The button that opened the draw is gone, so keyboard focus moves to the match.
              matchRef.current?.focus({ preventScroll: true });
            }}
          />
        ) : null}

        <EditSecretSantaModal open={editOpen} onClose={() => setEditOpen(false)} event={data} />

        <DeleteConfirmModal
          open={deleteOpen}
          onClose={() => setDeleteOpen(false)}
          onConfirm={() => {
            deleteEvent.mutate(eventId, {
              onSuccess: () => router.push("/secret-santa"),
            });
          }}
          title={t("Delete Event", {
            $id: "secretSanta.detail.deleteModalTitle",
          })}
          description={t(
            "Are you sure you want to delete this Secret Santa event? This action cannot be undone.",
            { $id: "secretSanta.detail.deleteModalDescription" },
          )}
          confirmLabel={t("Delete Event", {
            $id: "secretSanta.detail.deleteModalConfirm",
          })}
          isPending={deleteEvent.isPending}
        />

        <DeleteConfirmModal
          open={leaveOpen}
          onClose={() => setLeaveOpen(false)}
          onConfirm={() => {
            leaveEvent.mutate(eventId, {
              onSuccess: () => router.push("/secret-santa"),
              onError: () => {
                setLeaveOpen(false);
                toast.error(
                  t("Couldn't leave Secret Santa. Refresh the event and try again.", {
                    $id: "secretSanta.detail.leaveError",
                  }),
                );
              },
            });
          }}
          title={t("Leave event", { $id: "secretSanta.detail.leaveModalTitle" })}
          description={t("Leave this Secret Santa event?", {
            $id: "secretSanta.detail.leaveModalDescription",
          })}
          confirmLabel={t("Leave event", { $id: "secretSanta.detail.leaveModalConfirm" })}
          isPending={leaveEvent.isPending}
        />
      </div>
    </SecretSantaPageShell>
  );
}
