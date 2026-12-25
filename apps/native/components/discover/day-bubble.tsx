import { AvatarStack } from "@/components/discover/avatar-stack";
import { AnimatedPressable } from "@/components/ui/animated-pressable";
import { Text } from "@/components/ui/text";
import { formatLongDate, formatRelativeDay } from "@/lib/discover";
import type { FriendUpcomingWishlist } from "@wishlist/backend/types/discover";
import { useGT, useLocale } from "gt-react-native";
import * as React from "react";
import { Pressable, ScrollView, View } from "react-native";
import Animated, { interpolate, useAnimatedStyle, type SharedValue } from "react-native-reanimated";
import Svg, { Path } from "react-native-svg";
import { useCSSVariable, useUniwind } from "uniwind";

const HEADER_HEIGHT = 48;
const ROW_HEIGHT = 48;
const BODY_PADDING = 8;
/** Half a row shows past the last whole one, so a busy day reads as scrollable. */
const MAX_VISIBLE_ROWS = 4.5;
const BODY_INSET = 12;
const BODY_RADIUS = 22;
/** Radius of the rim the bubble draws around the day it grew from. */
const NECK_RADIUS = 21;
const NECK_FILLET = 10;
/** From the centre of the day to the near edge of the bubble's body. */
const NECK_LENGTH = 29;
/** How far the body may rise past the calendar's top before it opens downwards instead. */
const MAX_RISE = 24;

/**
 * A day's events in a bubble that grows out of the day itself, dimming what is around it.
 * Positioned in the calendar page's coordinates; `progress` runs from 0 (shut) to 1 (open).
 */
export function DayBubble({
  dateKey,
  events,
  centerX,
  centerY,
  pageWidth,
  progress,
  onOpenWishlist,
  onClose,
}: {
  dateKey: string;
  events: FriendUpcomingWishlist[];
  centerX: number;
  centerY: number;
  pageWidth: number;
  progress: SharedValue<number>;
  onOpenWishlist: (wishlistId: string) => void;
  onClose: () => void;
}) {
  const t = useGT();
  const locale = useLocale();
  const { theme } = useUniwind();
  const isDark = theme.includes("dark");
  const fill = String(useCSSVariable(isDark ? "--color-bg-muted" : "--color-card-bg"));

  const height =
    HEADER_HEIGHT + Math.min(events.length, MAX_VISIBLE_ROWS) * ROW_HEIGHT + BODY_PADDING * 2;
  const opensUp = centerY - NECK_LENGTH - height >= -MAX_RISE;
  // Next to an edge there is no room for the neck to flare on that side, so the body's own
  // side runs straight down into it.
  const flare = NECK_RADIUS + NECK_FILLET;
  const flaresLeft = centerX - flare >= BODY_INSET + BODY_RADIUS;
  const flaresRight = centerX + flare <= pageWidth - BODY_INSET - BODY_RADIUS;
  const left = flaresLeft ? BODY_INSET : centerX - NECK_RADIUS;
  const right = flaresRight ? BODY_INSET : pageWidth - centerX - NECK_RADIUS;
  const top = opensUp ? centerY - NECK_LENGTH - height : centerY + NECK_LENGTH;

  const scrimStyle = useAnimatedStyle(() => ({ opacity: progress.get() }));
  const bodyStyle = useAnimatedStyle(() => ({
    opacity: interpolate(progress.get(), [0, 0.15], [0, 1], "clamp"),
    transform: [{ scale: interpolate(progress.get(), [0, 1], [0.15, 1]) }],
  }));
  const contentStyle = useAnimatedStyle(() => ({
    opacity: interpolate(progress.get(), [0.55, 1], [0, 1], "clamp"),
  }));
  const neckStyle = useAnimatedStyle(() => ({
    opacity: interpolate(progress.get(), [0, 0.15], [0, 1], "clamp"),
    transform: [{ scale: interpolate(progress.get(), [0, 0.3], [0.7, 1], "clamp") }],
  }));

  const straightCorner = {
    borderBottomLeftRadius: opensUp && !flaresLeft ? 0 : BODY_RADIUS,
    borderBottomRightRadius: opensUp && !flaresRight ? 0 : BODY_RADIUS,
    borderTopLeftRadius: !opensUp && !flaresLeft ? 0 : BODY_RADIUS,
    borderTopRightRadius: !opensUp && !flaresRight ? 0 : BODY_RADIUS,
  };

  return (
    <>
      {/* Oversized: the sheet's scroll view clips it to everything on screen. */}
      <Animated.View
        className="absolute -inset-x-10 -bottom-[2000px] -top-[1000px]"
        style={scrimStyle}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t("Close")}
          className="flex-1 bg-black/15 dark:bg-black/50"
          onPress={onClose}
        />
      </Animated.View>

      <Animated.View
        accessibilityViewIsModal
        onAccessibilityEscape={onClose}
        className="absolute bg-card-bg shadow-lg dark:bg-bg-muted"
        style={[
          { top, left, right, height, ...straightCorner },
          { transformOrigin: [centerX - left, opensUp ? height + NECK_LENGTH : -NECK_LENGTH, 0] },
          bodyStyle,
        ]}
      >
        <Animated.View
          className="flex-1 px-4"
          style={[{ paddingVertical: BODY_PADDING }, contentStyle]}
        >
          <View
            className="flex-row items-center gap-3 border-b border-border-subtle"
            style={{ height: HEADER_HEIGHT }}
          >
            <Text
              numberOfLines={1}
              maxFontSizeMultiplier={1.3}
              className="min-w-0 flex-1 text-base font-extrabold text-text"
            >
              {formatLongDate(dateKey, locale)}
            </Text>
            <Text maxFontSizeMultiplier={1.3} className="shrink-0 text-sm font-extrabold text-text">
              {formatRelativeDay(dateKey, locale)}
            </Text>
          </View>
          <ScrollView
            nestedScrollEnabled
            bounces={false}
            scrollEnabled={events.length > MAX_VISIBLE_ROWS}
            showsVerticalScrollIndicator={false}
          >
            {events.map((event) => (
              <AnimatedPressable
                key={event.wishlist_id}
                accessibilityRole="button"
                onPress={() => onOpenWishlist(event.wishlist_id)}
                pressedScale={0.98}
                className="flex-row items-center gap-3"
                style={{ height: ROW_HEIGHT }}
              >
                <AvatarStack events={[event]} size={32} />
                <Text
                  numberOfLines={1}
                  maxFontSizeMultiplier={1.3}
                  className="min-w-0 flex-1 font-bold text-text"
                >
                  {event.wishlist_title}
                </Text>
                <Text
                  numberOfLines={1}
                  maxFontSizeMultiplier={1.3}
                  className="max-w-[40%] shrink-0 text-sm text-text-muted"
                >
                  {event.friend_name}
                </Text>
              </AnimatedPressable>
            ))}
          </ScrollView>
        </Animated.View>
      </Animated.View>

      <Animated.View
        pointerEvents="none"
        className="absolute"
        style={[
          {
            left: centerX - flare,
            top: centerY - flare,
            width: flare * 2,
            height: flare * 2,
          },
          neckStyle,
        ]}
      >
        <Svg
          width={flare * 2}
          height={flare * 2}
          viewBox={`${-flare} ${-flare} ${flare * 2} ${flare * 2}`}
          style={{ transform: [{ scaleY: opensUp ? 1 : -1 }] }}
        >
          <Path d={neckPath(flaresLeft, flaresRight)} fill={fill} />
        </Svg>
        <View className="absolute inset-0 items-center justify-center">
          <View className="size-8 items-center justify-center rounded-full bg-brand">
            <Text
              maxFontSizeMultiplier={1.3}
              className="text-sm font-extrabold text-primary-foreground"
            >
              {Number(dateKey.slice(-2))}
            </Text>
          </View>
        </View>
      </Animated.View>
    </>
  );
}

/** The rim around the day, flaring up into the body's edge. Centred on the day, opening up. */
function neckPath(flaresLeft: boolean, flaresRight: boolean) {
  const r = NECK_RADIUS;
  // One point into the body, so no hairline shows between the two.
  const edge = -NECK_LENGTH;
  const leftFlare = flaresLeft
    ? `M ${-r - NECK_FILLET} ${edge - 1} V ${edge} Q ${-r} ${edge} ${-r} ${edge + NECK_FILLET}`
    : `M ${-r} ${edge - 1}`;
  const rightFlare = flaresRight
    ? `V ${edge + NECK_FILLET} Q ${r} ${edge} ${r + NECK_FILLET} ${edge} V ${edge - 1}`
    : `V ${edge - 1}`;
  return `${leftFlare} V 0 A ${r} ${r} 0 0 0 ${r} 0 ${rightFlare} Z`;
}
