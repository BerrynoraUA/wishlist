import { AnimatedPressable } from "@/components/ui/animated-pressable";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { ScreenTopBackdrop } from "@/components/ui/screen-top-backdrop";
import { StyledImage } from "@/components/ui/styled-image";
import { Text } from "@/components/ui/text";
import { SecretSantaIdleDrawRing } from "@/components/secret-santa/secret-santa-draw-ring";
import { SecretSantaPersonAvatar } from "@/components/secret-santa/secret-santa-person-avatar";
import {
  SecretSantaExclusions,
  type SecretSantaExclusionSelection,
} from "@/components/secret-santa/secret-santa-exclusions";
import { MascotEmptyState, type MascotVariant } from "@/components/shared/mascot-empty-state";
import { useGiftSuggestions } from "@/hooks/use-secret-santa";
import { useCurrencyFormatter } from "@/hooks/use-currency";
import {
  formatSecretSantaDateCompact,
  getSecretSantaPersonName,
  MIN_PARTICIPANTS_TO_LAUNCH,
  getSecretSantaAccent,
} from "@/lib/secret-santa";
import * as React from "react";
import { ScopedTheme, useUniwind } from "uniwind";
import type { Dispatch, ReactNode, SetStateAction } from "react";
import { motionDuration, useReducedMotion } from "@/lib/motion";
import { getNativeAccentForWishlistAccent, getNativeThemeName, getThemeMode } from "@/lib/theme";
import { cn } from "@/lib/utils";
import { getWishlistAccentClass } from "@/lib/wishlists";
import type {
  SecretSantaDetails,
  SecretSantaPendingInvite,
  SecretSantaPerson,
  VisibleItem,
} from "@wishlist/backend/types/secret-santa";
import {
  ArrowUpRight,
  CalendarDays,
  ChevronDown,
  ChevronUp,
  CircleCheck,
  Clock3,
  Copy,
  Gift,
  Image as ImageIcon,
  MoreHorizontal,
  Pencil,
  Share2,
  Shuffle,
  Trash2,
  Users,
  UserMinus,
} from "lucide-react-native";
import { useGT, useLocale } from "gt-react-native";
import { ActivityIndicator, Linking, Pressable, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useHorizontalSafeArea } from "@/lib/layout";
import type { LucideIcon } from "lucide-react-native";

function HeroChip({ icon, label }: { icon: LucideIcon; label: string }) {
  return (
    <View className="h-9 min-w-0 flex-1 flex-row items-center justify-center gap-1.5 rounded-full border border-white/25 bg-black/40 px-2.5">
      <Icon as={icon} className="size-3.5 shrink-0 text-white" />
      <Text
        className="text-xs font-bold text-white"
        numberOfLines={1}
        adjustsFontSizeToFit
        minimumFontScale={0.78}
      >
        {label}
      </Text>
    </View>
  );
}

function formatSecretSantaPeopleCount(count: number, t: ReturnType<typeof useGT>) {
  return count === 1 ? t("1 person") : t("{count} people", { count });
}

export function SecretSantaDetailHero({
  event,
  totalPeople,
  isOwner,
  onCopyLink,
  onEdit,
  onDelete,
  onLeave,
}: {
  event: SecretSantaDetails;
  totalPeople: number;
  isOwner: boolean;
  onCopyLink: () => void;
  onEdit: () => void;
  onDelete: () => void;
  onLeave?: () => void;
}) {
  const t = useGT();
  const insets = useSafeAreaInsets();
  const horizontal = useHorizontalSafeArea();
  const locale = useLocale();
  const { formatPrice } = useCurrencyFormatter();
  const reduceMotion = useReducedMotion();
  const hasActionsMenu = isOwner || Boolean(onLeave);
  const headerActionsCount = Number(hasActionsMenu);
  const headerActionsRightPadding = headerActionsCount === 1 ? "pe-12" : "";
  const eventDateLabel = formatSecretSantaDateCompact(event.event_date, locale ?? "en");
  const budgetLabel = formatPrice(event.budget, event.currency);
  const peopleCountLabel = formatSecretSantaPeopleCount(totalPeople, t);

  return (
    <View className="w-full self-stretch border-b border-border-subtle">
      <ScreenTopBackdrop>
        <View
          className={cn("absolute inset-0", getWishlistAccentClass(getSecretSantaAccent(event.id)))}
        />
        {event.image_url ? (
          <StyledImage
            source={{ uri: event.image_url }}
            contentFit="cover"
            blurRadius={6}
            transition={reduceMotion ? 0 : motionDuration.fast}
            className="absolute inset-0 size-full opacity-60"
          />
        ) : null}
        <View className="absolute inset-0 bg-linear-to-b from-black/55 via-black/40 to-black/55" />
      </ScreenTopBackdrop>

      <View
        className="overflow-visible px-4 pb-4"
        style={{
          paddingTop: insets.top + 8,
          marginLeft: horizontal.left,
          marginRight: horizontal.right,
        }}
      >
        {headerActionsCount > 0 ? (
          <View
            className="absolute end-4 z-10 flex-row items-center justify-end gap-2"
            style={{ top: insets.top + 8 }}
          >
            {hasActionsMenu ? (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <AnimatedPressable
                    accessibilityRole="button"
                    accessibilityLabel={t("Secret Santa actions")}
                    hitSlop={6}
                    className="size-9 items-center justify-center rounded-full border border-white/25 bg-black/40"
                  >
                    <Icon as={MoreHorizontal} className="size-4 text-white" />
                  </AnimatedPressable>
                </DropdownMenuTrigger>
                <DropdownMenuContent className="min-w-44">
                  {isOwner ? (
                    <>
                      <DropdownMenuItem onPress={onEdit}>
                        <Icon as={Pencil} className="size-4 text-popover-foreground" />
                        <Text>{t("Edit")}</Text>
                      </DropdownMenuItem>
                      {!event.is_started ? (
                        <DropdownMenuItem onPress={onCopyLink}>
                          <Icon as={Copy} className="size-4 text-popover-foreground" />
                          <Text>{t("Copy invite link")}</Text>
                        </DropdownMenuItem>
                      ) : null}
                      <DropdownMenuItem
                        onPress={onDelete}
                        className="active:bg-danger-bg dark:active:bg-danger-bg/90"
                      >
                        <Icon as={Trash2} className="size-4 text-destructive" />
                        <Text className="text-destructive">{t("Delete")}</Text>
                      </DropdownMenuItem>
                    </>
                  ) : (
                    <DropdownMenuItem
                      onPress={onLeave}
                      className="active:bg-danger-bg dark:active:bg-danger-bg/90"
                    >
                      <Icon as={UserMinus} className="size-4 text-destructive" />
                      <Text className="text-destructive">{t("Leave event")}</Text>
                    </DropdownMenuItem>
                  )}
                </DropdownMenuContent>
              </DropdownMenu>
            ) : null}
          </View>
        ) : null}

        <View className="gap-4">
          {event.image_url ? (
            <View className="flex-row items-start gap-3">
              <View className="size-24 shrink-0 overflow-hidden rounded-2xl border border-white/35 bg-white/15">
                <StyledImage
                  source={{ uri: event.image_url }}
                  contentFit="cover"
                  cachePolicy="memory-disk"
                  recyclingKey={event.id}
                  transition={reduceMotion ? 0 : motionDuration.fast}
                  className="size-full"
                />
              </View>
              <View
                className={cn(
                  "min-w-0 flex-1 justify-center",
                  headerActionsCount > 0 && headerActionsRightPadding,
                )}
                style={{ minHeight: 96 }}
              >
                <Text className="text-[21px] font-extrabold leading-6 text-white" numberOfLines={3}>
                  {event.name}
                </Text>
              </View>
            </View>
          ) : (
            <View>
              <View
                className={cn("min-w-0", headerActionsCount > 0 && headerActionsRightPadding)}
                style={{ minHeight: headerActionsCount > 0 ? 36 : undefined }}
              >
                <Text className="text-[21px] font-extrabold leading-6 text-white" numberOfLines={2}>
                  {event.name}
                </Text>
              </View>
            </View>
          )}

          <View className="w-full flex-row items-center gap-2">
            <HeroChip icon={CalendarDays} label={eventDateLabel} />
            <HeroChip icon={Gift} label={budgetLabel} />
            <HeroChip icon={Users} label={peopleCountLabel} />
          </View>
        </View>
      </View>
    </View>
  );
}

export function SecretSantaPeopleSection({
  title,
  description,
  emptyText,
  people,
  ownerId,
  onRemove,
  emptyMascot,
  footer,
  exclusions,
  onExclusionsChange,
}: {
  title: string;
  description?: string;
  emptyText: string;
  people: Array<SecretSantaPerson | SecretSantaPendingInvite>;
  ownerId?: string;
  onRemove?: (person: SecretSantaPerson | SecretSantaPendingInvite) => void;
  emptyMascot?: MascotVariant;
  footer?: ReactNode;
  exclusions?: SecretSantaExclusionSelection;
  onExclusionsChange?: Dispatch<SetStateAction<SecretSantaExclusionSelection>>;
}) {
  const t = useGT();
  const [expandedId, setExpandedId] = React.useState<string | null>(null);
  const participants = people.filter(
    (person): person is SecretSantaPerson => !("invite_id" in person),
  );

  return (
    <View className="gap-3 rounded-xl border border-border-subtle bg-card-bg p-4 shadow-sm">
      <View className="gap-1">
        <View className="flex-row items-baseline justify-between gap-2">
          <Text className="text-lg font-extrabold text-text">{title}</Text>
          {people.length > 0 ? (
            <Text
              className="text-sm font-bold text-text-muted"
              style={{ fontVariant: ["tabular-nums"] }}
            >
              {people.length}
            </Text>
          ) : null}
        </View>
        {description ? (
          <Text className="text-sm leading-5 text-text-muted">{description}</Text>
        ) : null}
      </View>

      {people.length === 0 ? (
        emptyMascot ? (
          <MascotEmptyState compact variant={emptyMascot} message={emptyText} />
        ) : (
          <Text className="rounded-xl bg-bg-subtle p-3 text-sm text-text-muted">{emptyText}</Text>
        )
      ) : (
        <View className="gap-2">
          {people.map((person) => {
            const key = "invite_id" in person ? person.invite_id : person.id;
            const isPendingInvite = "invite_id" in person;
            const isOrganizer = !isPendingInvite && Boolean(ownerId) && person.id === ownerId;
            const subtitle =
              person.nickname ?? (isPendingInvite ? t("Invitation pending") : t("Wishlane member"));
            const canEditExclusions = !isPendingInvite && Boolean(exclusions && onExclusionsChange);
            const isExpanded = canEditExclusions && expandedId === person.id;
            const excludedCount = isPendingInvite ? 0 : (exclusions?.[person.id]?.size ?? 0);

            return (
              <View key={key} className="overflow-hidden rounded-lg bg-bg-subtle">
                <Pressable
                  accessibilityRole={canEditExclusions ? "button" : undefined}
                  accessibilityState={canEditExclusions ? { expanded: isExpanded } : undefined}
                  disabled={!canEditExclusions}
                  onPress={() => setExpandedId(isExpanded ? null : person.id)}
                  className={cn(
                    "flex-row items-center gap-3 p-3",
                    canEditExclusions && "active:bg-bg-muted",
                  )}
                >
                  <SecretSantaPersonAvatar person={person} />
                  <View className="min-w-0 flex-1">
                    <Text className="font-bold text-text" numberOfLines={1}>
                      {getSecretSantaPersonName(person, t)}
                    </Text>
                    <Text className="text-sm text-text-muted" numberOfLines={1}>
                      {person.nickname ? `@${subtitle}` : subtitle}
                    </Text>
                    {excludedCount > 0 ? (
                      <Text className="text-xs font-bold text-destructive" numberOfLines={1}>
                        {excludedCount === 1
                          ? t("1 exclusion")
                          : t("{count} exclusions", { count: excludedCount })}
                      </Text>
                    ) : null}
                  </View>
                  {isPendingInvite ? (
                    <View className="rounded-full bg-info-bg px-2 py-1">
                      <Text className="text-[11px] font-extrabold text-info">{t("Pending")}</Text>
                    </View>
                  ) : null}
                  {isOrganizer ? (
                    <View className="rounded-full bg-bg-muted px-2 py-1">
                      <Text className="text-[11px] font-extrabold text-text-muted">
                        {t("Organizer")}
                      </Text>
                    </View>
                  ) : null}
                  {onRemove && !isOrganizer ? (
                    <Button
                      variant="ghost"
                      size="icon"
                      accessibilityLabel={t("Remove {name}", {
                        name: getSecretSantaPersonName(person, t),
                      })}
                      onPress={() => onRemove(person)}
                      className="rounded-full"
                    >
                      <Icon as={UserMinus} className="size-4 text-destructive" />
                    </Button>
                  ) : null}
                  {canEditExclusions ? (
                    <Icon
                      as={isExpanded ? ChevronUp : ChevronDown}
                      className="size-4 text-text-muted"
                    />
                  ) : null}
                </Pressable>
                {isExpanded && exclusions && onExclusionsChange ? (
                  <SecretSantaExclusions
                    giverId={person.id}
                    participants={participants}
                    exclusions={exclusions}
                    onChange={onExclusionsChange}
                  />
                ) : null}
              </View>
            );
          })}
        </View>
      )}
      {footer}
    </View>
  );
}

export function SecretSantaReceiverCard({
  eventId,
  receiver,
}: {
  eventId: string;
  receiver: SecretSantaPerson;
}) {
  const t = useGT();
  const { theme } = useUniwind();
  // Wears the event's own accent, like the hero above it, in the current light or dark mode.
  const eventTheme = getNativeThemeName(
    getThemeMode(theme),
    getNativeAccentForWishlistAccent(getSecretSantaAccent(eventId)),
  );

  return (
    <ScopedTheme theme={eventTheme}>
      <View className="gap-3 rounded-xl border border-brand/25 bg-brand-lighter p-4">
        <View className="flex-row items-center gap-3">
          <SecretSantaPersonAvatar person={receiver} sizeClassName="size-12" />
          <View className="min-w-0 flex-1">
            <Text className="text-sm font-bold text-brand">{t("Your Secret Santa match")}</Text>
            <Text className="text-xl font-extrabold text-text" numberOfLines={1}>
              {getSecretSantaPersonName(receiver, t)}
            </Text>
            {receiver.nickname ? (
              <Text className="text-sm text-text-muted" numberOfLines={1}>
                @{receiver.nickname}
              </Text>
            ) : null}
          </View>
          <Icon as={Gift} className="size-6 text-brand" />
        </View>
      </View>
    </ScopedTheme>
  );
}

/** Covers the match until this person has watched the draw. */
export function SecretSantaRevealCard({
  participants,
  revealing,
  onReveal,
}: {
  participants: SecretSantaPerson[];
  revealing: boolean;
  onReveal: () => void;
}) {
  const t = useGT();

  return (
    <View className="gap-4 rounded-xl border border-border-subtle bg-card-bg p-4 shadow-sm">
      <SecretSantaIdleDrawRing people={participants} paused={revealing} />
      <View className="gap-1">
        <Text className="text-center text-xl font-extrabold text-text">
          {t("Names are drawn!")}
        </Text>
        <Text className="text-center text-sm leading-5 text-text-muted">
          {t("Ready to find out who you're gifting?")}
        </Text>
      </View>
      <Button size="lg" onPress={onReveal}>
        <Icon as={Gift} className="size-4 text-primary-foreground" />
        <Text>{t("Reveal my match")}</Text>
      </Button>
    </View>
  );
}

export function SecretSantaLaunchCard({
  canLaunch,
  pendingInvitesCount,
  participantsCount,
  onLaunch,
  onInvite,
}: {
  canLaunch: boolean;
  pendingInvitesCount: number;
  participantsCount: number;
  onLaunch: () => void;
  onInvite: () => void;
}) {
  const t = useGT();
  const missingParticipants = Math.max(MIN_PARTICIPANTS_TO_LAUNCH - participantsCount, 0);
  const status = canLaunch
    ? t("Everyone is in. Draw names when you're ready!")
    : missingParticipants > 0
      ? missingParticipants === 1
        ? t("You need 1 more participant before you can draw names.")
        : t("You need {count} more participants before you can draw names.", {
            count: missingParticipants,
          })
      : pendingInvitesCount === 1
        ? t("Waiting on 1 invite to be answered.")
        : t("Waiting on {count} invites to be answered.", { count: pendingInvitesCount });

  return (
    <View className="gap-4 rounded-xl border border-border-subtle bg-card-bg p-4 shadow-sm">
      <View className="gap-1.5">
        <Text className="text-lg font-extrabold text-text">{t("Ready to draw?")}</Text>
        <View className="flex-row items-center gap-2">
          <Icon
            as={canLaunch ? CircleCheck : missingParticipants > 0 ? Users : Clock3}
            className={canLaunch ? "size-4 text-success" : "size-4 text-text-muted"}
          />
          <Text className="flex-1 text-sm leading-5 text-text-muted">{status}</Text>
        </View>
      </View>

      <View className="flex-row gap-2">
        <Button
          variant={canLaunch ? "outline" : "default"}
          className="min-w-0 flex-1"
          onPress={onInvite}
        >
          <Icon
            as={Share2}
            className={canLaunch ? "size-4 text-text" : "size-4 text-primary-foreground"}
          />
          <Text numberOfLines={1}>{t("Invite friends")}</Text>
        </Button>
        <Button
          variant={canLaunch ? "default" : "outline"}
          className="min-w-0 flex-1"
          disabled={!canLaunch}
          accessibilityHint={!canLaunch ? status : undefined}
          onPress={onLaunch}
        >
          <Icon
            as={Shuffle}
            className={canLaunch ? "size-4 text-primary-foreground" : "size-4 text-text-muted"}
          />
          <Text numberOfLines={1}>{t("Draw names")}</Text>
        </Button>
      </View>
    </View>
  );
}

export function SecretSantaGiftSuggestions({
  receiverId,
  budget,
  currency,
}: {
  receiverId?: string;
  budget: number;
  currency: string | null;
}) {
  const t = useGT();
  const { formatPrice } = useCurrencyFormatter();
  const query = useGiftSuggestions(receiverId, budget);
  const items = query.data?.items ?? [];

  return (
    <View className="gap-3 rounded-xl border border-border-subtle bg-card-bg p-4 shadow-sm">
      <View className="gap-1">
        <Text className="text-lg font-extrabold text-text">{t("Gift suggestions")}</Text>
        <Text className="text-sm leading-5 text-text-muted">
          {t("Visible wishlist items within {budget}.", {
            budget: formatPrice(budget, currency),
          })}
        </Text>
      </View>

      {query.isLoading ? (
        <View className="items-center justify-center rounded-xl bg-bg-subtle p-5">
          <ActivityIndicator colorClassName="accent-brand" />
        </View>
      ) : null}
      {query.isError ? (
        <Text className="rounded-xl bg-danger-bg p-3 text-sm font-semibold text-destructive">
          {t("Failed to load gift suggestions.")}
        </Text>
      ) : null}
      {!query.isLoading && !query.isError && items.length === 0 ? (
        <Text className="rounded-xl bg-bg-subtle p-3 text-sm text-text-muted">
          {t("No visible gift suggestions yet.")}
        </Text>
      ) : null}

      {items.map((item) => (
        <GiftSuggestionRow
          key={item.id}
          item={item}
          priceLabel={formatPrice(
            item.has_discount && item.discount_price ? item.discount_price : item.price,
            item.currency,
          )}
        />
      ))}
    </View>
  );
}

function GiftSuggestionRow({ item, priceLabel }: { item: VisibleItem; priceLabel: string }) {
  const reduceMotion = useReducedMotion();
  const url = item.url;

  return (
    <Pressable
      accessibilityRole={url ? "link" : undefined}
      disabled={!url}
      onPress={url ? () => void Linking.openURL(url).catch(() => {}) : undefined}
      className={cn(
        "flex-row items-center gap-3 rounded-xl bg-bg-subtle p-3",
        url && "active:bg-brand-lighter",
      )}
    >
      <View className="size-14 items-center justify-center overflow-hidden rounded-xl bg-bg-muted">
        {item.image_url ? (
          <StyledImage
            source={{ uri: item.image_url }}
            contentFit="cover"
            transition={reduceMotion ? 0 : motionDuration.fast}
            className="size-full"
          />
        ) : (
          <Icon as={ImageIcon} className="size-5 text-text-light" />
        )}
      </View>
      <View className="min-w-0 flex-1 gap-1">
        <Text className="font-extrabold text-text" numberOfLines={2}>
          {item.name}
        </Text>
        <Text className="text-xs font-semibold text-text-muted" numberOfLines={1}>
          {item.wishlist_title}
        </Text>
      </View>
      <View className="items-end gap-1">
        {priceLabel ? (
          <Text className="text-sm font-extrabold text-brand" numberOfLines={1}>
            {priceLabel}
          </Text>
        ) : null}
        {url ? <Icon as={ArrowUpRight} className="size-3.5 text-text-muted" /> : null}
      </View>
    </Pressable>
  );
}
