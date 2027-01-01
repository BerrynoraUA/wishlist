import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Icon } from "@/components/ui/icon";
import { Text } from "@/components/ui/text";
import { DiscoverItemCard } from "@/components/discover/discover-item-card";
import { formatDiscoverDate, normalizeDiscoverItem } from "@/lib/discover";
import type { DiscoverSection as DiscoverSectionType } from "@wishlist/backend/types/discover";
import type { Item } from "@wishlist/backend/types/item";
import { useReducedMotion } from "@/lib/motion";
import { CalendarDays, Gift } from "lucide-react-native";
import { useGT, useLocale } from "gt-react-native";
import * as React from "react";
import {
  Dimensions,
  type FlatList,
  type ListRenderItemInfo,
  View,
  type ViewStyle,
} from "react-native";
import Animated, {
  Extrapolation,
  interpolate,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useSharedValue,
  type SharedValue,
} from "react-native-reanimated";

type DiscoverCardEntry = {
  item: Item;
  reservedByName: string | null;
};

let cachedWindowWidth = Dimensions.get("window").width;
const windowWidthListeners = new Set<() => void>();
let windowDimensionsSubscription: ReturnType<typeof Dimensions.addEventListener> | null = null;

function getWindowWidth() {
  return cachedWindowWidth;
}

function subscribeWindowWidth(listener: () => void) {
  windowWidthListeners.add(listener);
  if (!windowDimensionsSubscription) {
    cachedWindowWidth = Dimensions.get("window").width;
    windowDimensionsSubscription = Dimensions.addEventListener("change", ({ window }) => {
      if (cachedWindowWidth === window.width) return;
      cachedWindowWidth = window.width;
      windowWidthListeners.forEach((notify) => notify());
    });
  }

  return () => {
    windowWidthListeners.delete(listener);
    if (windowWidthListeners.size === 0) {
      windowDimensionsSubscription?.remove();
      windowDimensionsSubscription = null;
    }
  };
}

function useWindowWidth() {
  return React.useSyncExternalStore(subscribeWindowWidth, getWindowWidth, getWindowWidth);
}

function getCardKey(entry: DiscoverCardEntry) {
  return entry.item.id;
}

const AnimatedCarouselCard = React.memo(function AnimatedCarouselCard({
  index,
  scrollX,
  snapInterval,
  containerStyle,
  children,
}: {
  index: number;
  scrollX: SharedValue<number>;
  snapInterval: number;
  containerStyle: ViewStyle;
  children: React.ReactNode;
}) {
  // Dim peeking cards with a single flat leaf overlay instead of setting opacity < 1 on the
  // card tree, which triggers CoreAnimation group-opacity offscreen passes on every frame.
  const dimOverlayStyle = useAnimatedStyle(() => {
    const offset = index * snapInterval - scrollX.get();
    const progress = offset / snapInterval;

    return {
      opacity: interpolate(progress, [-1, 0, 1.6], [0.4, 0, 0.15], Extrapolation.CLAMP),
    };
  });

  return (
    <View style={containerStyle}>
      {children}
      <Animated.View
        pointerEvents="none"
        className="absolute inset-0 rounded-xl bg-bg"
        style={dimOverlayStyle}
      />
    </View>
  );
});

const DiscoverSectionCard = React.memo(function DiscoverSectionCard({
  entry,
  index,
  cardWidth,
  containerStyle,
  currentUserId,
  onOpenItem,
  reduceMotion,
  scrollX,
  snapInterval,
}: {
  entry: DiscoverCardEntry;
  index: number;
  cardWidth: number;
  containerStyle: ViewStyle;
  currentUserId?: string | null;
  onOpenItem: (item: Item, reservedByName?: string | null) => void;
  reduceMotion: boolean;
  scrollX: SharedValue<number>;
  snapInterval: number;
}) {
  const handlePress = React.useCallback(() => {
    onOpenItem(entry.item, entry.reservedByName);
  }, [entry.item, entry.reservedByName, onOpenItem]);

  const card = (
    <DiscoverItemCard
      item={entry.item}
      width={cardWidth}
      currentUserId={currentUserId}
      reservedByName={entry.reservedByName}
      onPress={handlePress}
    />
  );

  if (reduceMotion) {
    return <View style={containerStyle}>{card}</View>;
  }

  return (
    <AnimatedCarouselCard
      index={index}
      scrollX={scrollX}
      snapInterval={snapInterval}
      containerStyle={containerStyle}
    >
      {card}
    </AnimatedCarouselCard>
  );
});

export const DiscoverSection = React.memo(function DiscoverSection({
  section,
  cardWidth,
  gridGap,
  currentUserId,
  avatarUrl,
  headerAccessory,
  onOpenItem,
}: {
  section: DiscoverSectionType;
  cardWidth: number;
  gridGap: number;
  currentUserId?: string | null;
  avatarUrl?: string | null;
  headerAccessory?: React.ReactNode;
  onOpenItem: (item: Item, reservedByName?: string | null) => void;
}) {
  const t = useGT();
  const locale = useLocale();
  const windowWidth = useWindowWidth();
  // Matches the screen's centered content column, capped at 900.
  const edgeBleed = (windowWidth - Math.min(windowWidth - 32, 900)) / 2;
  const items = React.useMemo<DiscoverCardEntry[]>(
    () =>
      section.items.map((source) => ({
        item: normalizeDiscoverItem(source),
        reservedByName: source.reservedByName ?? null,
      })),
    [section.items],
  );
  const visibleDate = React.useMemo(
    () => formatDiscoverDate(section.date, locale),
    [locale, section.date],
  );
  const avatarUri = avatarUrl || section.avatar_url || null;
  const avatarSource = React.useMemo(() => (avatarUri ? { uri: avatarUri } : null), [avatarUri]);
  const reduceMotion = useReducedMotion();
  const snapInterval = cardWidth + gridGap;
  const listRef = React.useRef<FlatList>(null);
  const previousSectionIdRef = React.useRef(section.id);
  const scrollX = useSharedValue(0);
  const scrollHandler = useAnimatedScrollHandler((event) => {
    scrollX.set(event.contentOffset.x);
  });

  React.useEffect(() => {
    if (previousSectionIdRef.current === section.id) return;
    previousSectionIdRef.current = section.id;
    if (scrollX.get() !== 0) {
      scrollX.set(0);
      listRef.current?.scrollToOffset({ offset: 0, animated: false });
    }
  }, [scrollX, section.id]);

  const listStyle = React.useMemo(() => ({ marginEnd: -edgeBleed }), [edgeBleed]);
  const contentContainerStyle = React.useMemo(() => ({ paddingEnd: edgeBleed }), [edgeBleed]);
  const cardContainerStyle = React.useMemo(() => ({ marginEnd: gridGap }), [gridGap]);
  const getItemLayout = React.useCallback(
    (_data: ArrayLike<DiscoverCardEntry> | null | undefined, index: number) => ({
      length: snapInterval,
      offset: index * snapInterval,
      index,
    }),
    [snapInterval],
  );
  const renderItem = React.useCallback(
    ({ item: entry, index }: ListRenderItemInfo<DiscoverCardEntry>) => (
      <DiscoverSectionCard
        entry={entry}
        index={index}
        cardWidth={cardWidth}
        containerStyle={cardContainerStyle}
        currentUserId={currentUserId}
        onOpenItem={onOpenItem}
        reduceMotion={reduceMotion}
        scrollX={scrollX}
        snapInterval={snapInterval}
      />
    ),
    [cardContainerStyle, cardWidth, currentUserId, onOpenItem, reduceMotion, scrollX, snapInterval],
  );

  return (
    <View className="gap-3">
      <View className="flex-row items-center gap-3">
        <Avatar alt={section.owner} className="size-11">
          {avatarSource ? <AvatarImage source={avatarSource} /> : null}
          <AvatarFallback initialsClassName="text-sm" />
        </Avatar>
        <View className="min-w-0 flex-1">
          <Text className="text-base font-extrabold text-text" numberOfLines={1}>
            {section.owner}
          </Text>
          <Text className="text-sm font-semibold text-text-muted" numberOfLines={1}>
            @{section.username} / {section.wishlist}
          </Text>
        </View>
        {visibleDate ? (
          <View className="flex-row items-center gap-1 rounded-full bg-brand-lighter px-2.5 py-1.5">
            <Icon as={CalendarDays} className="size-3.5 text-brand" />
            <Text className="text-xs font-extrabold text-brand">{visibleDate}</Text>
          </View>
        ) : null}
        {headerAccessory}
      </View>

      {items.length > 0 ? (
        <Animated.FlatList
          ref={listRef}
          horizontal
          data={items}
          renderItem={renderItem}
          keyExtractor={getCardKey}
          getItemLayout={getItemLayout}
          initialNumToRender={3}
          maxToRenderPerBatch={2}
          windowSize={3}
          removeClippedSubviews
          showsHorizontalScrollIndicator={false}
          style={listStyle}
          contentContainerStyle={contentContainerStyle}
          onScroll={reduceMotion ? undefined : scrollHandler}
          scrollEventThrottle={1}
          snapToInterval={snapInterval}
          snapToAlignment="start"
          disableIntervalMomentum
          decelerationRate="fast"
        />
      ) : (
        <View className="items-center justify-center rounded-xl border border-border-subtle bg-card-bg p-6">
          <Icon as={Gift} className="mb-2 size-8 text-text-light" />
          <Text className="text-sm font-semibold text-text-muted">{t("No gifts here yet.")}</Text>
        </View>
      )}
    </View>
  );
});
