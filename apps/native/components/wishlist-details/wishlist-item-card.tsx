import { PendingSync } from "@/components/shared/pending-sync";
import { AnimatedPressable } from "@/components/ui/animated-pressable";
import type { GiftAction } from "@/components/items/gift-confirm-sheet";
import { ItemImage } from "@/components/items/item-image";
import {
  PurchaseActionIcon,
  PurchaseActionLabel,
  PurchaseActionTint,
  ReservationActionIcon,
} from "@/components/items/status-action-icon";
import { useReportItem } from "@/hooks/use-items";
import { ItemPriorityMedallion, useItemCardBorderStyle } from "@/components/items/item-labels";
import { ActionBottomSheetConfirm } from "@/components/ui/action-bottom-sheet";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  useDropdownMenuPreview,
} from "@/components/ui/dropdown-menu";
import { Icon } from "@/components/ui/icon";
import { Text } from "@/components/ui/text";
import { TouchTarget } from "@/components/ui/touch-target";
import {
  buildReservationLabel,
  getItemPriority,
  getItemReservationState,
  getItemStoreFromUrl,
  getSalePercentOff,
  getTranslatedItemPriorityLabel,
  isDiscountActive,
} from "@/lib/items";
import { hapticSuccess, hapticToggle } from "@/lib/haptics";
import { cn } from "@/lib/utils";
import { getValidHttpUrl } from "@/lib/urls";
import { isStarPriorityId } from "@wishlist/backend/lib";
import type { Item } from "@wishlist/backend/types/item";
import * as Clipboard from "expo-clipboard";
import { Copy, Eye, EyeOff, Flag, Heart, Pencil, Trash2 } from "lucide-react-native";
import { useGT } from "gt-react-native";
import * as React from "react";
import { View } from "react-native";

export const WishlistItemCard = React.memo(function WishlistItemCard({
  item,
  width,
  currentUserId,
  isOwner,
  showDiscountBadge,
  showOwnerReservation = false,
  hideOthersReservation,
  reserveActionsSpace,
  reservedByName,
  voteCount,
  hasVoted,
  onPress,
  onEdit,
  onDelete,
  onToggleVote,
  onGiftAction,
  reservePending = false,
  boughtPending = false,
}: {
  item: Item;
  width: number;
  currentUserId: string;
  isOwner: boolean;
  showDiscountBadge: boolean;
  showOwnerReservation?: boolean;
  hideOthersReservation: boolean;
  /** Leaves room for the action buttons on a card that has none. */
  reserveActionsSpace: boolean;
  reservedByName?: string | null;
  voteCount: number;
  hasVoted: boolean;
  onPress: (item: Item) => void;
  onEdit?: (item: Item) => void;
  onDelete?: (item: Item) => void;
  onToggleVote?: (itemId: string) => void;
  /** Asks the screen to confirm. The sheet can't live here: a filter may drop the card. */
  onGiftAction: (item: Item, action: GiftAction) => void;
  reservePending?: boolean;
  boughtPending?: boolean;
}) {
  const t = useGT();
  const [reserverRevealed, setReserverRevealed] = React.useState(false);
  const reservation = getItemReservationState({
    status: item.status,
    reservedBy: item.reserved_by,
    currentUserId,
    hideOthersReservation,
  });
  const reservationLabel = buildReservationLabel(
    {
      ...reservation,
      reservedByName,
    },
    t,
    { revealName: reserverRevealed },
  );
  const isTaken =
    Boolean(reservationLabel) && (!isOwner || showOwnerReservation || reservation.reservedByMe);
  const canRevealReserver = showOwnerReservation && isTaken && Boolean(reservedByName);
  const priorityLabel = getTranslatedItemPriorityLabel(t, item.priority_id);
  const priority = getItemPriority(item.priority_id);
  const cardBorderStyle = useItemCardBorderStyle(priority, item.color_index);
  // Only Starred hangs a medallion off the bottom edge of the card.
  const medallionPriority = priority && isStarPriorityId(priority.id) ? priority : null;
  const store = getItemStoreFromUrl(item.url);
  const itemUrl = getValidHttpUrl(item.url) ?? "";
  const showCopyLink = itemUrl.length > 0;
  const canReport = !isOwner;
  const showMenu = Boolean(showCopyLink || canReport || (isOwner && (onEdit || onDelete)));
  const hasActiveDiscount = isDiscountActive(item.has_discount, item.discount_end_date);
  const salePercentOff = getSalePercentOff(
    item.price,
    item.discount_price,
    showDiscountBadge && hasActiveDiscount,
  );
  const canReserve = reservation.canToggleReservation;
  const canBuy = reservation.canToggleBought;
  const {
    cardRef: menuCardRef,
    triggerRef: menuTriggerRef,
    openMenu,
    onOpenChange: onMenuOpenChange,
    preview: menuPreview,
  } = useDropdownMenuPreview();
  const [menuOpen, setMenuOpen] = React.useState(false);
  const [reportSheetMounted, setReportSheetMounted] = React.useState(false);
  const [reportConfirmationOpen, setReportConfirmationOpen] = React.useState(false);

  const handleMenuOpenChange = React.useCallback(
    (open: boolean) => {
      setMenuOpen(open);
      onMenuOpenChange(open);
    },
    [onMenuOpenChange],
  );

  async function handleCopyLink() {
    if (!itemUrl) return;
    await Clipboard.setStringAsync(itemUrl);
    hapticSuccess();
  }

  return (
    // The medallion hangs below the card, so the row has to leave it room.
    <View style={{ width }} className={cn(medallionPriority && "pb-3.5")}>
      <DropdownMenu className="relative" onOpenChange={handleMenuOpenChange}>
        <View ref={menuCardRef} collapsable={false}>
          <AnimatedPressable
            accessibilityRole="button"
            accessibilityLabel={t('Open "{name}"', { name: item.name })}
            onPress={() => onPress(item)}
            onLongPress={showMenu ? openMenu : undefined}
            pressedScale={1}
            pressedOpacity={1}
            className="rounded-xl border border-border-subtle bg-card-bg"
            // The priority is what tints the card — no separate item colour.
            style={cardBorderStyle}
          >
            <ItemImage
              item={item}
              reservationLabel={isTaken ? reservationLabel : null}
              stampLabel={reserverRevealed ? reservedByName : null}
              overlayAction={
                canRevealReserver ? (
                  <AnimatedPressable
                    accessibilityRole="button"
                    accessibilityLabel={
                      reserverRevealed ? t("Hide who reserved this") : t("Show who reserved this")
                    }
                    onPress={(event) => {
                      event.stopPropagation();
                      setReserverRevealed((value) => !value);
                    }}
                    hitSlop={8}
                    className="size-9 items-center justify-center rounded-full border border-border-subtle bg-card-bg shadow-sm"
                  >
                    <Icon as={reserverRevealed ? EyeOff : Eye} className="size-5 text-text-muted" />
                  </AnimatedPressable>
                ) : null
              }
              purchased={reservation.isPurchased}
              priority={priority}
              priorityLabel={priorityLabel}
              salePercentOff={salePercentOff}
              showDiscountPrice={hasActiveDiscount}
              size="card"
            />
            {/* The bottom padding clears the Starred medallion; every card has it to match. */}
            <View className="gap-2 p-3 pb-5">
              <View className="gap-0.5">
                <View className="flex-row items-center gap-2">
                  <View className="min-w-0 flex-1 gap-1">
                    <Text
                      className={cn("text-sm font-extrabold text-text", isTaken && "opacity-50")}
                      numberOfLines={1}
                    >
                      {item.name}
                    </Text>
                    <PendingSync id={item.id} />
                  </View>
                  {!isOwner && onToggleVote ? (
                    <TouchTarget
                      accessibilityRole="button"
                      accessibilityLabel={hasVoted ? t("Remove vote") : t("Vote for item")}
                      onPress={(event) => {
                        event.stopPropagation();
                        hapticToggle(!hasVoted);
                        onToggleVote(item.id);
                      }}
                      slop={{ x: 4, y: 10 }}
                      contentClassName={cn(
                        "flex-row items-center gap-1 rounded-full border px-2 py-1",
                        hasVoted
                          ? "border-brand-button-border bg-brand-button"
                          : "border-transparent bg-bg-subtle",
                      )}
                    >
                      <Icon
                        as={Heart}
                        className={cn(
                          "size-3.5",
                          hasVoted ? "text-brand-button-foreground" : "text-text-muted",
                        )}
                      />
                      <Text
                        className={cn(
                          "text-xs font-bold",
                          hasVoted ? "text-brand-button-foreground" : "text-text-muted",
                        )}
                      >
                        {voteCount}
                      </Text>
                    </TouchTarget>
                  ) : null}
                </View>
                {/* Kept even when empty, so every card is the same height. */}
                <Text
                  className={cn("text-[13px] text-text-muted", isTaken && "opacity-50")}
                  numberOfLines={1}
                >
                  {store ?? " "}
                </Text>
              </View>

              {canReserve || canBuy ? (
                <View className="flex-row gap-2">
                  {canReserve ? (
                    <AnimatedPressable
                      accessibilityRole="button"
                      accessibilityLabel={
                        reservation.isReserved ? t("Release reservation") : t("Reserve this gift")
                      }
                      disabled={reservePending}
                      onPress={(event) => {
                        event.stopPropagation();
                        onGiftAction(item, reservation.isReserved ? "release" : "reserve");
                      }}
                      className={cn(
                        "min-w-0 flex-1 flex-row items-center justify-center gap-2 rounded-lg border px-3 py-3",
                        reservation.isReserved
                          ? "border-border-light bg-bg-subtle"
                          : "border-brand-button-border bg-brand-button",
                      )}
                    >
                      <ReservationActionIcon
                        reserved={reservation.isReserved}
                        className={cn(
                          "size-4",
                          reservation.isReserved ? "text-text" : "text-brand-button-foreground",
                        )}
                      />
                      <Text
                        numberOfLines={1}
                        className={cn(
                          "text-sm font-extrabold",
                          reservation.isReserved ? "text-text" : "text-brand-button-foreground",
                        )}
                      >
                        {reservation.isReserved ? t("Release") : t("Reserve")}
                      </Text>
                    </AnimatedPressable>
                  ) : null}

                  {canBuy ? (
                    <AnimatedPressable
                      accessibilityRole="button"
                      accessibilityLabel={
                        reservation.isPurchased
                          ? t("Mark as not purchased")
                          : t("Mark as purchased")
                      }
                      disabled={boughtPending}
                      onPress={(event) => {
                        event.stopPropagation();
                        onGiftAction(item, reservation.isPurchased ? "undo" : "buy");
                      }}
                      className="min-w-0 flex-1 flex-row items-center justify-center gap-2 rounded-lg border border-transparent px-3 py-3"
                    >
                      <PurchaseActionTint purchased={reservation.isPurchased} />
                      <PurchaseActionIcon purchased={reservation.isPurchased} />
                      <PurchaseActionLabel
                        purchased={reservation.isPurchased}
                        className="text-sm font-extrabold"
                      >
                        {reservation.isPurchased ? t("Undo") : t("Buy")}
                      </PurchaseActionLabel>
                    </AnimatedPressable>
                  ) : null}
                </View>
              ) : reserveActionsSpace ? (
                // As tall as the buttons that other cards in the list show here.
                <View className="border border-transparent py-3">
                  <Text className="text-sm font-extrabold"> </Text>
                </View>
              ) : null}
            </View>
            {medallionPriority ? (
              <View className="absolute inset-x-0 -bottom-3.5 items-center" pointerEvents="none">
                <ItemPriorityMedallion priority={medallionPriority} label={priorityLabel} />
              </View>
            ) : null}
          </AnimatedPressable>
        </View>
        {showMenu ? (
          <DropdownMenuTrigger asChild>
            <AnimatedPressable
              ref={menuTriggerRef}
              pointerEvents="none"
              className="absolute inset-0 opacity-0"
            />
          </DropdownMenuTrigger>
        ) : null}
        {showMenu && menuOpen ? (
          <DropdownMenuContent backdrop="blur" preview={menuPreview} sideOffset={10}>
            {showCopyLink ? (
              <DropdownMenuItem layout="action" onPress={handleCopyLink}>
                <Text className="flex-1">{t("Copy link")}</Text>
                <Icon as={Copy} className="ms-auto size-4 text-text-muted" />
              </DropdownMenuItem>
            ) : null}
            {onEdit ? (
              <DropdownMenuItem layout="action" onPress={() => onEdit(item)}>
                <Text className="flex-1">{t("Edit")}</Text>
                <Icon as={Pencil} className="ms-auto size-4 text-text-muted" />
              </DropdownMenuItem>
            ) : null}
            {onDelete ? (
              <DropdownMenuItem
                layout="action"
                variant="destructive"
                onPress={() => onDelete(item)}
              >
                <Text className="flex-1">{t("Delete")}</Text>
                <Icon as={Trash2} className="ms-auto size-4 text-destructive" />
              </DropdownMenuItem>
            ) : null}
            {canReport ? (
              <DropdownMenuItem
                layout="action"
                variant="destructive"
                onPress={() => {
                  setReportSheetMounted(true);
                  setReportConfirmationOpen(true);
                }}
              >
                <Text className="flex-1">{t("Report")}</Text>
                <Icon as={Flag} className="ms-auto size-4 text-destructive" />
              </DropdownMenuItem>
            ) : null}
          </DropdownMenuContent>
        ) : null}
      </DropdownMenu>
      {reportSheetMounted ? (
        <WishlistItemReportConfirmSheet
          itemId={item.id}
          open={reportConfirmationOpen}
          onClose={() => setReportConfirmationOpen(false)}
        />
      ) : null}
    </View>
  );
});

function WishlistItemReportConfirmSheet({
  itemId,
  open,
  onClose,
}: {
  itemId: string;
  open: boolean;
  onClose: () => void;
}) {
  const t = useGT();
  const reportItem = useReportItem();

  return (
    <ActionBottomSheetConfirm
      open={open}
      title={t("Report this item?")}
      message={t("Our team will take a look. You can only report an item once.")}
      confirmLabel={t("Report")}
      isPending={reportItem.isPending}
      tone="destructive"
      onClose={onClose}
      onConfirm={() => {
        reportItem.mutate(itemId, { onSettled: onClose });
      }}
    />
  );
}
