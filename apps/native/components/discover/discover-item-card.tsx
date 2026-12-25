import { AnimatedPressable } from "@/components/ui/animated-pressable";
import { ItemImage } from "@/components/items/item-image";
import { ItemPriorityMedallion, useItemCardBorderStyle } from "@/components/items/item-labels";
import { Text } from "@/components/ui/text";
import {
  buildReservationLabel,
  getItemPriority,
  getItemReservationState,
  getItemStoreFromUrl,
  getSalePercentOff,
  getTranslatedItemPriorityLabel,
} from "@/lib/items";
import { useTextHeight } from "@/lib/layout";
import { cn } from "@/lib/utils";
import { isStarPriorityId } from "@wishlist/backend/lib";
import type { Item } from "@wishlist/backend/types/item";
import { useGT } from "gt-react-native";
import { View } from "react-native";

/** Two `leading-5` title lines plus one `text-xs` store line, before font scaling. */
const CARD_TEXT_HEIGHT = 56;
/** The store line's `mt-0.5`, which does not scale with the font. */
const STORE_MARGIN = 2;

export function DiscoverItemCard({
  item,
  width,
  currentUserId,
  reservedByName,
  purchasedMode = false,
  stampLabel,
  onPress,
}: {
  item: Item;
  width: number;
  currentUserId?: string | null;
  reservedByName?: string | null;
  purchasedMode?: boolean;
  /** Replaces the ribbon text, e.g. who the gift is for. */
  stampLabel?: string | null;
  onPress: () => void;
}) {
  const t = useGT();
  const textHeight = useTextHeight(CARD_TEXT_HEIGHT);
  const reservation = getItemReservationState({
    status: item.status,
    reservedBy: item.reserved_by,
    currentUserId,
  });
  const reservationLabel = buildReservationLabel({ ...reservation, reservedByName }, t);
  const priorityLabel = getTranslatedItemPriorityLabel(t, item.priority_id) ?? item.priority_name;
  const priority = getItemPriority(item.priority_id ?? item.priority_name);
  const cardBorderStyle = useItemCardBorderStyle(priority, item.color_index);
  const store = getItemStoreFromUrl(item.url);
  const salePercentOff = getSalePercentOff(item.price, item.discount_price, item.has_discount);
  const isTaken = Boolean(reservationLabel);
  // Only Starred hangs a medallion off the bottom edge of the card.
  const medallionPriority = priority && isStarPriorityId(priority.id) ? priority : null;

  return (
    // The medallion hangs below the card, so the row has to leave it room.
    <View style={{ width }} className={cn(medallionPriority && "pb-3.5")}>
      <AnimatedPressable
        accessibilityRole="button"
        accessibilityLabel={t('Open "{name}"', { name: item.name })}
        onPress={onPress}
        pressedScale={0.98}
        className="rounded-xl border border-border-subtle bg-card-bg shadow-sm"
        // Purchased state wins, otherwise the priority tints the card.
        style={purchasedMode ? { borderColor: "rgba(22, 163, 74, 0.18)" } : cardBorderStyle}
      >
        <ItemImage
          item={item}
          reservationLabel={reservationLabel}
          stampLabel={stampLabel}
          purchased={reservation.isPurchased}
          priority={priority}
          priorityLabel={priorityLabel}
          salePercentOff={salePercentOff}
          showDiscountPrice={Boolean(item.has_discount)}
          size="card"
        />

        <View className="gap-2 p-3">
          {/* Always leaves room for the longest text, so every card is the same height. */}
          <View style={{ minHeight: textHeight + STORE_MARGIN }}>
            <Text
              className={cn("text-sm font-extrabold leading-5 text-text", isTaken && "opacity-50")}
              numberOfLines={2}
            >
              {item.name}
            </Text>
            {store ? (
              <Text
                className={cn(
                  "mt-0.5 text-xs font-semibold text-text-muted",
                  isTaken && "opacity-50",
                )}
                numberOfLines={1}
              >
                {store}
              </Text>
            ) : null}
          </View>
        </View>
        {medallionPriority ? (
          <View className="absolute inset-x-0 -bottom-3.5 items-center" pointerEvents="none">
            <ItemPriorityMedallion priority={medallionPriority} label={priorityLabel} />
          </View>
        ) : null}
      </AnimatedPressable>
    </View>
  );
}
