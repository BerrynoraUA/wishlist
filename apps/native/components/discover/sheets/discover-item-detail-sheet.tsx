import { hapticSuccess } from "@/lib/haptics";
import { useRef as useSheetScrollRef } from "react";
import type { ScrollView as SheetScrollViewType } from "react-native";
import {
  BottomSheet,
  BottomSheetHeader,
  BottomSheetScrollView,
  type BottomSheetRef,
} from "@/components/ui/bottom-sheet";
import {
  GiftConfirmSheet,
  isPurchaseAction,
  type GiftRequest,
} from "@/components/items/gift-confirm-sheet";
import { ItemImage } from "@/components/items/item-image";
import { ItemReportButton } from "@/components/items/item-report-button";
import { ActionBottomSheetConfirm } from "@/components/ui/action-bottom-sheet";
import { Button } from "@/components/ui/button";
import { useReportItem } from "@/hooks/use-items";
import { Icon } from "@/components/ui/icon";
import { Text } from "@/components/ui/text";
import {
  buildReservationLabel,
  getItemPriority,
  getItemReservationState,
  getItemStoreFromUrl,
  getSalePercentOff,
  getTranslatedItemPriorityLabel,
} from "@/lib/items";
import { getLinkUrl, getValidHttpUrl } from "@/lib/urls";
import type { Item } from "@wishlist/backend/types/item";
import { Copy, ExternalLink, LockKeyhole, ShoppingCart } from "lucide-react-native";
import * as Clipboard from "expo-clipboard";
import { useGT } from "gt-react-native";
import * as React from "react";
import { ActivityIndicator, Linking, View } from "react-native";

export function DiscoverItemDetailSheet({
  item,
  reservedByName,
  currentUserId,
  reservePending,
  boughtPending,
  onClose,
  onToggleReserve,
  onToggleBought,
}: {
  item: Item | null;
  reservedByName?: string | null;
  currentUserId?: string | null;
  reservePending?: boolean;
  boughtPending?: boolean;
  onClose: () => void;
  onToggleReserve: (itemId: string) => void;
  onToggleBought: (itemId: string) => void;
}) {
  const t = useGT();
  const sheetRef = React.useRef<BottomSheetRef>(null);
  const sheetScrollRef = useSheetScrollRef<SheetScrollViewType>(null);
  const [giftRequest, setGiftRequest] = React.useState<GiftRequest | null>(null);
  const [reportOpen, setReportOpen] = React.useState(false);
  const reportItem = useReportItem();

  if (!item) return null;
  const selectedItem = item;

  const reservation = getItemReservationState({
    status: item.status,
    reservedBy: item.reserved_by,
    currentUserId,
  });
  const reservationLabel = buildReservationLabel({ ...reservation, reservedByName }, t);
  const priorityLabel = getTranslatedItemPriorityLabel(t, item.priority_id) ?? item.priority_name;
  const priority = getItemPriority(item.priority_id ?? item.priority_name);
  const itemUrl = getValidHttpUrl(item.url) ?? "";
  const additionalLinks = (item.additional_links ?? [])
    .map((link) => ({ ...link, url: getLinkUrl(link.url) }))
    .filter((link): link is typeof link & { url: string } => link.url !== null);
  const hasLinks = itemUrl.length > 0 || additionalLinks.length > 0;
  const salePercentOff = getSalePercentOff(item.price, item.discount_price, item.has_discount);

  function openLink(url: string | null) {
    if (!url) return;
    void Linking.openURL(url);
  }

  async function copyLink(url: string | null) {
    const link = url?.trim();
    if (!link) return;
    await Clipboard.setStringAsync(link);
    hapticSuccess();
  }

  function confirmReservation() {
    if (!reservation.canToggleReservation) return;
    setGiftRequest({ action: reservation.isReserved ? "release" : "reserve", item: selectedItem });
  }

  function confirmBought() {
    if (!reservation.canToggleBought) return;
    setGiftRequest({ action: reservation.isPurchased ? "undo" : "buy", item: selectedItem });
  }

  // Actions stay visible but are locked when the viewer can't perform them. "Undo" only
  // appears for a purchase this viewer made — someone else's purchase shows a locked "Buy".
  const canReserve = reservation.canToggleReservation;
  const canBuy = reservation.canToggleBought;
  const canUndoPurchase = reservation.isPurchased && canBuy;
  const reservedByMe = reservation.isReserved && reservation.reservedByMe;
  // A purchased gift is reserved too, so both buttons report the state they are locked in.
  const showAsReserved = reservation.isReserved || reservation.isPurchased;

  const actions = (
    <View className="w-full flex-row gap-2 border-t border-border-subtle bg-bg-elevated px-5 pt-3">
      <Button
        variant="tinted"
        size="lg"
        disabled={!canReserve || reservePending}
        onPress={confirmReservation}
        accessibilityLabel={reservedByMe ? t("Release reservation") : t("Reserve this gift")}
        className={
          reservedByMe
            ? "min-w-0 flex-1 rounded-lg border border-border-light bg-bg-subtle"
            : "min-w-0 flex-1 rounded-lg border border-brand-button-border bg-brand-button"
        }
      >
        {reservePending ? (
          <ActivityIndicator
            colorClassName={reservedByMe ? "accent-text" : "accent-brand-button-foreground"}
          />
        ) : null}
        <Icon
          as={LockKeyhole}
          className={reservedByMe ? "size-4 text-text" : "size-4 text-brand-button-foreground"}
        />
        <Text
          numberOfLines={1}
          className={reservedByMe ? "text-text" : "text-brand-button-foreground"}
        >
          {reservedByMe ? t("Release") : showAsReserved ? t("Reserved") : t("Reserve")}
        </Text>
      </Button>
      <Button
        variant="tinted"
        size="lg"
        disabled={!canBuy || boughtPending}
        onPress={confirmBought}
        className={
          canUndoPurchase
            ? "min-w-0 flex-1 rounded-lg border border-border-light bg-bg-subtle"
            : "min-w-0 flex-1 rounded-lg border border-buy-button-border bg-buy-fill"
        }
      >
        {boughtPending ? (
          <ActivityIndicator
            colorClassName={canUndoPurchase ? "accent-destructive" : "accent-buy-button-foreground"}
          />
        ) : null}
        <Icon
          as={ShoppingCart}
          className={
            canUndoPurchase ? "size-4 text-destructive" : "size-4 text-buy-button-foreground"
          }
        />
        <Text
          numberOfLines={1}
          className={canUndoPurchase ? "text-destructive" : "text-buy-button-foreground"}
        >
          {canUndoPurchase ? t("Undo") : reservation.isPurchased ? t("Purchased") : t("Buy")}
        </Text>
      </Button>
    </View>
  );

  return (
    <>
      <BottomSheet
        ref={sheetRef}
        scrollableRef={sheetScrollRef}
        detents={["auto"]}
        onDidDismiss={onClose}
        header={<BottomSheetHeader title={t("Item details")} />}
        footer={actions}
      >
        <BottomSheetScrollView
          ref={sheetScrollRef}
          showsVerticalScrollIndicator={false}
          contentContainerClassName="gap-5 px-5 pb-3"
        >
          <ItemImage
            item={item}
            reservationLabel={reservationLabel}
            purchased={reservation.isPurchased}
            priority={priority}
            priorityLabel={priorityLabel}
            salePercentOff={salePercentOff}
            showDiscountPrice={Boolean(item.has_discount)}
            overlayAction={<ItemReportButton onPress={() => setReportOpen(true)} />}
            size="detail"
          />

          <View className="gap-3">
            <Text className="text-2xl font-extrabold leading-7 text-text">{item.name}</Text>

            {item.description ? (
              <Text className="text-sm leading-6 text-text-muted">{item.description}</Text>
            ) : null}
          </View>

          {hasLinks ? (
            <View className="gap-2">
              {itemUrl ? (
                <View className="flex-row gap-2">
                  <Button
                    variant="outline"
                    onPress={() => openLink(itemUrl)}
                    className="min-w-0 flex-1 justify-start"
                  >
                    <Icon as={ExternalLink} className="size-4 text-text" />
                    <Text numberOfLines={1}>{t("Go to store")}</Text>
                  </Button>
                  <Button
                    variant="outline"
                    size="icon"
                    accessibilityLabel={t("Copy link")}
                    onPress={() => void copyLink(itemUrl)}
                  >
                    <Icon as={Copy} className="size-4 text-text" />
                  </Button>
                </View>
              ) : null}
              {additionalLinks.map((link, index) => (
                <Button
                  key={`${link.url}-${index}`}
                  variant="outline"
                  className="justify-start"
                  onPress={() => openLink(link.url)}
                >
                  <Icon as={ExternalLink} className="size-4 text-text" />
                  <Text numberOfLines={1}>
                    {link.title || getItemStoreFromUrl(link.url) || t("Link")}
                  </Text>
                </Button>
              ))}
            </View>
          ) : null}
        </BottomSheetScrollView>
      </BottomSheet>
      <ActionBottomSheetConfirm
        open={reportOpen}
        title={t("Report this item?")}
        message={t("Our team will take a look. You can only report an item once.")}
        confirmLabel={t("Report")}
        isPending={reportItem.isPending}
        tone="destructive"
        onClose={() => setReportOpen(false)}
        onConfirm={() => {
          reportItem.mutate(item.id, { onSettled: () => setReportOpen(false) });
        }}
      />
      <GiftConfirmSheet
        request={giftRequest}
        onClose={() => setGiftRequest(null)}
        onConfirm={(request) => {
          const toggle = isPurchaseAction(request.action) ? onToggleBought : onToggleReserve;
          toggle(request.item.id);
        }}
      />
    </>
  );
}
