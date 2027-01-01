import { Icon } from "@/components/ui/icon";
import { StyledImage } from "@/components/ui/styled-image";
import { Text } from "@/components/ui/text";
import { CARD_BADGE_HEIGHT, ItemPriorityBadge } from "@/components/items/item-labels";
import { ItemRibbon } from "@/components/items/item-ribbon";
import { useCurrencyFormatter } from "@/hooks/use-currency";
import { useReducedMotion } from "@/lib/motion";
import { cn } from "@/lib/utils";
import { isStarPriorityId } from "@wishlist/backend/lib";
import type { Item } from "@wishlist/backend/types/item";
import { Gift } from "lucide-react-native";
import { useGT } from "gt-react-native";
import * as React from "react";
import { View } from "react-native";
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";

const TAKEN_SCRIM_OPACITY = 0.4;
const TAKEN_SCRIM_STYLE = { opacity: TAKEN_SCRIM_OPACITY } as const;
const SALE_BADGE_STYLE = { height: CARD_BADGE_HEIGHT } as const;
const DIM_TRANSITION_MS = 420;

type ItemRibbonTransition =
  | {
      id: string;
      key: number;
      phase: "enter";
      fromScrim: number;
      toScrim: number;
    }
  | {
      id: string;
      key: number;
      phase: "exit";
      fromScrim: number;
      toScrim: number;
      leaving: {
        purchased: boolean;
        label: string;
        isStamp: boolean;
      };
    };

function AnimatedDimScrim({ fromOpacity, toOpacity }: { fromOpacity: number; toOpacity: number }) {
  const opacity = useSharedValue(fromOpacity);

  React.useEffect(() => {
    opacity.set(withTiming(toOpacity, { duration: DIM_TRANSITION_MS }));
  }, [opacity, toOpacity]);

  const animatedStyle = useAnimatedStyle(() => ({
    opacity: opacity.get(),
  }));

  return (
    <Animated.View
      pointerEvents="none"
      className="absolute inset-0 bg-bg-muted"
      style={animatedStyle}
    />
  );
}

export const ItemImage = React.memo(function ItemImage({
  item,
  reservationLabel,
  stampLabel,
  overlayAction,
  purchased,
  priority,
  priorityLabel,
  salePercentOff,
  showDiscountPrice,
  size,
}: {
  item: Item;
  reservationLabel?: string | null;
  /** Overrides the ribbon text, e.g. with a revealed reserver name. */
  stampLabel?: string | null;
  /** Control pinned to the top-start corner, e.g. the reveal toggle. */
  overlayAction?: React.ReactNode;
  purchased: boolean;
  priority: ReturnType<typeof import("@/lib/items").getItemPriority>;
  priorityLabel?: string | null;
  salePercentOff?: number | null;
  showDiscountPrice: boolean;
  size: "card" | "detail";
}) {
  const t = useGT();
  const { formatPrice } = useCurrencyFormatter();
  const reduceMotion = useReducedMotion();
  const isDetail = size === "detail";
  const isTaken = Boolean(reservationLabel);
  const status = isTaken ? (purchased ? "purchased" : "reserved") : "none";
  const label = stampLabel ?? (purchased ? t("Purchased") : t("Reserved"));
  const isStamp = Boolean(stampLabel);

  const [transition, setTransition] = React.useState<ItemRibbonTransition | null>(null);
  const previousRef = React.useRef({ id: item.id, status, label, isStamp });
  const transitionSeqRef = React.useRef(0);

  React.useLayoutEffect(() => {
    const previous = previousRef.current;
    previousRef.current = { id: item.id, status, label, isStamp };

    if (previous.id !== item.id) {
      setTransition((current) => (current ? null : current));
      return;
    }

    if (previous.status === status) return;

    if (reduceMotion) {
      setTransition((current) => (current ? null : current));
      return;
    }

    transitionSeqRef.current += 1;
    const key = transitionSeqRef.current;
    const wasTaken = previous.status !== "none";

    if (status !== "none") {
      setTransition({
        id: item.id,
        key,
        phase: "enter",
        fromScrim: wasTaken ? TAKEN_SCRIM_OPACITY : 0,
        toScrim: TAKEN_SCRIM_OPACITY,
      });
    } else {
      setTransition({
        id: item.id,
        key,
        phase: "exit",
        fromScrim: TAKEN_SCRIM_OPACITY,
        toScrim: 0,
        leaving: {
          purchased: previous.status === "purchased",
          label: previous.label,
          isStamp: previous.isStamp,
        },
      });
    }
  }, [isStamp, item.id, label, reduceMotion, status]);

  const activeTransition = transition?.id === item.id ? transition : null;
  const activeTransitionKey = activeTransition?.key;
  const handleRibbonExited = React.useCallback(() => {
    setTransition((current) => (current?.key === activeTransitionKey ? null : current));
  }, [activeTransitionKey]);

  const imageSource = React.useMemo(
    () => (item.image_url ? { uri: item.image_url } : null),
    [item.image_url],
  );
  const priceLabel = formatPrice(item.price, item.currency);
  const discountLabel = showDiscountPrice ? formatPrice(item.discount_price, item.currency) : "";
  const animateDim =
    activeTransition != null && activeTransition.fromScrim !== activeTransition.toScrim;

  return (
    <View
      className={cn(
        "relative aspect-square items-center justify-center overflow-hidden bg-bg-muted",
        isDetail ? "rounded-2xl border border-border-subtle" : "w-full min-h-0 rounded-t-xl",
      )}
    >
      {imageSource ? (
        <StyledImage
          source={imageSource}
          contentFit="cover"
          contentPosition="center"
          cachePolicy="memory-disk"
          recyclingKey={item.id}
          transition={0}
          className="absolute inset-0 size-full"
        />
      ) : (
        <Icon
          as={Gift}
          className={isDetail ? "size-12 text-text-light" : "size-10 text-text-light"}
        />
      )}

      {animateDim ? (
        <AnimatedDimScrim
          key={activeTransition.key}
          fromOpacity={activeTransition.fromScrim}
          toOpacity={activeTransition.toScrim}
        />
      ) : isTaken ? (
        <View
          pointerEvents="none"
          className="absolute inset-0 bg-bg-muted"
          style={TAKEN_SCRIM_STYLE}
        />
      ) : null}

      {isTaken ? (
        <ItemRibbon
          key={activeTransition?.phase === "enter" ? activeTransition.key : "static"}
          purchased={purchased}
          label={label}
          isStamp={isStamp}
          isDetail={isDetail}
          phase={activeTransition?.phase === "enter" ? "enter" : "static"}
        />
      ) : activeTransition?.phase === "exit" ? (
        <ItemRibbon
          key={activeTransition.key}
          purchased={activeTransition.leaving.purchased}
          label={activeTransition.leaving.label}
          isStamp={activeTransition.leaving.isStamp}
          isDetail={isDetail}
          phase="exit"
          onExited={handleRibbonExited}
        />
      ) : null}

      {overlayAction ? (
        <View className={cn("absolute z-10", isDetail ? "start-3 top-3" : "start-2 top-2")}>
          {overlayAction}
        </View>
      ) : null}

      <View
        className={cn(
          "absolute end-2 top-2 z-10 items-end gap-1.5",
          isDetail && "end-3 top-3 max-w-[45%]",
        )}
      >
        {salePercentOff != null ? (
          <View
            className="items-center justify-center rounded-full border border-danger bg-danger-bg px-2.5"
            style={SALE_BADGE_STYLE}
          >
            <Text className="text-[11px] font-extrabold text-danger">
              {t("Sale -{percent}%", { percent: salePercentOff })}
            </Text>
          </View>
        ) : null}
        {priority && priorityLabel && !(isDetail && isStarPriorityId(priority.id)) ? (
          <ItemPriorityBadge priority={priority} label={priorityLabel} compact context="card" />
        ) : null}
      </View>

      {priceLabel ? (
        <View
          className={cn(
            "absolute bottom-2 end-2 z-10 flex-row items-center gap-1 rounded-full border border-brand/30 bg-card-bg/95 px-2.5 py-1",
            isDetail && "bottom-3 end-3 gap-2 px-3 py-1.5",
          )}
        >
          {discountLabel ? (
            <>
              <Text className="text-sm font-extrabold text-brand" numberOfLines={1}>
                {discountLabel}
              </Text>
              <Text className="text-xs font-bold text-text-muted line-through" numberOfLines={1}>
                {priceLabel}
              </Text>
            </>
          ) : (
            <Text className="text-sm font-extrabold text-brand" numberOfLines={1}>
              {priceLabel}
            </Text>
          )}
        </View>
      ) : null}
    </View>
  );
});
