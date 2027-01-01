import { PendingSync } from "@/components/shared/pending-sync";
import { AnimatedPressable } from "@/components/ui/animated-pressable";
import { InlineState } from "@/components/shared/inline-state";
import { Badge } from "@/components/ui/badge";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  useDropdownMenuPreview,
} from "@/components/ui/dropdown-menu";
import { Icon } from "@/components/ui/icon";
import { PinnedListHeader, usePinnedListHeaderPadding } from "@/components/ui/pinned-list-header";
import { CardGridSkeleton } from "@/components/ui/list-skeletons";
import { Skeleton } from "@/components/ui/skeleton";
import { SlideOutSpacer } from "@/components/ui/slide-out-filter-panel";
import { StyledFlashList } from "@/components/ui/styled-flash-list";
import { StyledImage } from "@/components/ui/styled-image";
import { Text } from "@/components/ui/text";
import { ZoomLink } from "@/components/ui/zoom-link";
import { GuideTarget } from "@/components/user-guide/guide-target";
import {
  useUserGuideStepCompletion,
  useUserGuideTargetRegistration,
} from "@/components/user-guide/user-guide-provider";
import { USER_GUIDE_STEP_IDS } from "@/components/user-guide/user-guide-config";
import { useMyStatistics } from "@/hooks/use-wishlists";
import { AnimatedListCard, useListCardRemoval } from "@/lib/card-motion";
import {
  FEED_GRID_GAPS,
  chunkRows,
  useContentLayout,
  useTabBarContentPadding,
  useTextHeight,
} from "@/lib/layout";
import { motionDuration, useReducedMotion } from "@/lib/motion";
import { cn } from "@/lib/utils";
import {
  WISHLIST_VISIBILITY_ICONS,
  getWishlistAccentClass,
  getWishlistVisibilityLabels,
} from "@/lib/wishlists";
import type { Wishlist } from "@wishlist/backend/types/wishlist";
import type { FlashListRef } from "@shopify/flash-list";
import {
  Gift,
  Link2,
  ListChecks,
  LockKeyhole,
  type LucideIcon,
  Package,
  Pencil,
  Plus,
  ShoppingBag,
  Trash2,
} from "lucide-react-native";
import { useGT } from "gt-react-native";
import * as React from "react";
import {
  I18nManager,
  type LayoutChangeEvent,
  Pressable,
  type TextStyle,
  useWindowDimensions,
  View,
} from "react-native";
import Animated, {
  Easing,
  Extrapolation,
  interpolate,
  type SharedValue,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";

type SheetState =
  | { type: "edit"; wishlist: Wishlist }
  | { type: "addItem"; wishlist: Wishlist }
  | { type: "delete"; wishlist: Wishlist }
  | null;

type WishlistListRow = Wishlist[];
const EMPTY_ROWS: WishlistListRow[] = [];
const AnimatedPressableContainer = Animated.createAnimatedComponent(Pressable);

function getWishlistRowKey(row: WishlistListRow) {
  return row.map((entry) => entry.id).join(":");
}

function getWishlistRowType(row: WishlistListRow, index: number) {
  return `${index === 0 ? "first" : "row"}-${row.length}`;
}

export function WishlistList({
  query,
  wishlists,
  filtersActive,
  FilterHeaderComponent,
  FilterPanelComponent,
  filterPanel,
  ListHeaderComponent,
  onEndReached,
  onOpenSheet,
}: {
  query: {
    refetch: () => Promise<unknown>;
    isLoading: boolean;
    isFetchingNextPage?: boolean;
    isError: boolean;
  };
  wishlists: Wishlist[];
  filtersActive: boolean;
  FilterHeaderComponent: React.ReactElement;
  /** A `SlideOutFilterPanel` shown under the filter row inside the pinned header. */
  FilterPanelComponent?: React.ReactElement;
  /** Drives the list spacer that makes room for `FilterPanelComponent`. */
  filterPanel?: { progress: SharedValue<number>; height: SharedValue<number> };
  ListHeaderComponent: React.ReactElement;
  onEndReached: () => void;
  onOpenSheet: (sheet: Exclude<SheetState, null>) => void;
}) {
  const t = useGT();
  const statisticsQuery = useMyStatistics();
  const completeOpenDetailStep = useUserGuideStepCompletion(
    USER_GUIDE_STEP_IDS.openWishlistDetails,
  );
  const { activeTargetId, requestMeasure } = useUserGuideTargetRegistration();
  const { paddingTop, onHeaderLayout } = usePinnedListHeaderPadding();
  const paddingBottom = useTabBarContentPadding();
  const { contentWidth, contentStyle, gridGap, columns, cardWidth } = useContentLayout({
    maxWidth: 1200,
    minCardWidth: 320,
    maxColumns: 3,
    gaps: FEED_GRID_GAPS,
  });
  const listRef = React.useRef<FlashListRef<WishlistListRow>>(null);
  const prepareForLayoutAnimationRender = React.useCallback(
    () => listRef.current?.prepareForLayoutAnimationRender(),
    [],
  );
  const visibleIds = React.useMemo(() => wishlists.map((wishlist) => wishlist.id), [wishlists]);
  const { exitingIds, removedIds } = useListCardRemoval(
    "wishlist",
    prepareForLayoutAnimationRender,
    visibleIds,
  );
  const rows = React.useMemo(
    () =>
      chunkRows(
        wishlists.filter((wishlist) => !removedIds.has(wishlist.id)),
        columns,
      ),
    [columns, removedIds, wishlists],
  );
  const data = query.isLoading ? EMPTY_ROWS : rows;
  const rowStyle = React.useMemo(() => [contentStyle, { gap: gridGap }], [contentStyle, gridGap]);
  const cardSlotStyle = React.useMemo(() => ({ width: cardWidth }), [cardWidth]);
  const listExtraData = React.useMemo(
    () => ({ cardSlotStyle, exitingIds, rowStyle }),
    [cardSlotStyle, exitingIds, rowStyle],
  );
  const contentContainerStyle = React.useMemo(
    () => ({ paddingTop, paddingBottom }),
    [paddingTop, paddingBottom],
  );
  const { refetch: refetchWishlists } = query;
  const { refetch: refetchStatistics } = statisticsQuery;
  const handleRefresh = React.useCallback(
    () => Promise.all([refetchWishlists(), refetchStatistics()]),
    [refetchStatistics, refetchWishlists],
  );
  const trackingGuideTarget = Boolean(activeTargetId && !activeTargetId.startsWith("nav-"));
  const filterProgress = filterPanel?.progress;
  const filterHeight = filterPanel?.height;
  const listHeader = React.useMemo(
    () => (
      <>
        {filterProgress && filterHeight ? (
          <SlideOutSpacer progress={filterProgress} height={filterHeight} />
        ) : null}
        <View className="max-w-300 pb-4" style={contentStyle}>
          {ListHeaderComponent}
        </View>
      </>
    ),
    [ListHeaderComponent, contentStyle, filterHeight, filterProgress],
  );
  const listFooter = React.useMemo(
    () => (
      <View className="gap-5" style={contentStyle}>
        {query.isLoading ? <CardGridSkeleton cardWidth={cardWidth} gridGap={gridGap} /> : null}
        {query.isError ? (
          <InlineState width={contentWidth} message={t("Failed to load wishlists.")} />
        ) : null}
        {!query.isLoading && !query.isError && wishlists.length === 0 && filtersActive ? (
          <InlineState
            width={contentWidth}
            mascot="magnifying-glass"
            message={t("No wishlists match your filters.")}
          />
        ) : null}
        {!query.isLoading && !query.isError && wishlists.length === 0 && !filtersActive ? (
          <InlineState
            width={contentWidth}
            mascot="gift-in-hands"
            message={t("No wishlists yet.")}
            pointToCreateButton
          />
        ) : null}
      </View>
    ),
    [
      cardWidth,
      contentStyle,
      contentWidth,
      filtersActive,
      gridGap,
      query.isError,
      query.isLoading,
      t,
      wishlists.length,
    ],
  );
  const renderRow = React.useCallback(
    ({ item, index }: { item: WishlistListRow; index: number }) => (
      <View className="flex-row" style={rowStyle}>
        {item.map((entry, entryIndex) => {
          const isFirstWishlistCard = index === 0 && entryIndex === 0;
          const card = (
            <AnimatedListCard
              kind="wishlist"
              id={entry.id}
              key={isFirstWishlistCard ? undefined : entryIndex}
              exiting={exitingIds.has(entry.id)}
              style={cardSlotStyle}
            >
              <WishlistCard
                wishlist={entry}
                width={cardWidth}
                onOpen={isFirstWishlistCard ? completeOpenDetailStep : undefined}
                onOpenSheet={onOpenSheet}
              />
            </AnimatedListCard>
          );

          return isFirstWishlistCard ? (
            <GuideTarget
              attachedTooltip={false}
              key={entryIndex}
              id="home-wishlist-card"
              style={cardSlotStyle}
              tooltipHorizontalOffset={-24}
            >
              {card}
            </GuideTarget>
          ) : (
            card
          );
        })}
      </View>
    ),
    [cardSlotStyle, cardWidth, completeOpenDetailStep, exitingIds, onOpenSheet, rowStyle],
  );

  return (
    <View className="flex-1">
      <PinnedListHeader
        onLayout={onHeaderLayout}
        panel={
          FilterPanelComponent ? (
            <View className="max-w-300 self-center" style={{ width: contentWidth }}>
              {FilterPanelComponent}
            </View>
          ) : undefined
        }
      >
        <View className="max-w-300 self-center" style={{ width: contentWidth }}>
          {FilterHeaderComponent}
        </View>
      </PinnedListHeader>
      <StyledFlashList
        onRefresh={handleRefresh}
        progressViewOffset={paddingTop}
        listRef={listRef}
        data={data}
        renderItem={renderRow}
        keyExtractor={getWishlistRowKey}
        getItemType={getWishlistRowType}
        className="flex-1"
        contentContainerStyle={contentContainerStyle}
        ItemSeparatorComponent={RowSeparator}
        onEndReached={onEndReached}
        isLoadingMore={query.isFetchingNextPage}
        onScroll={trackingGuideTarget ? requestMeasure : undefined}
        scrollEventThrottle={trackingGuideTarget ? 8 : undefined}
        ListHeaderComponent={listHeader}
        ListFooterComponent={listFooter}
        extraData={listExtraData}
      />
    </View>
  );
}

const STATS_EXPANDED_GAP = 12;
const STATS_MIN_WIDE_CARD_WIDTH = 170;
const STATS_COMPACT_GAP = 8;
const STATS_COMPACT_HEIGHT = 56;
const STATS_EXPANDED_HEIGHT_FALLBACK = 84;
/**
 * Slot each card lands in once the 2x2 grid folds into a single row. The fold
 * is mirror-symmetric: the top row spreads out to the edges while the bottom
 * row rises diagonally into the middle, so no two cards cross paths.
 */
const STATS_COMPACT_SLOTS = [0, 3, 1, 2];
const STATS_FOLD_EASING = Easing.bezier(0.25, 1, 0.5, 1);
const TABULAR_NUMS: TextStyle = { fontVariant: ["tabular-nums"] };

type StatEntry = {
  key: string;
  label: string;
  value: number;
  icon: LucideIcon;
};

export function WishlistListStatsRow() {
  const { fontScale } = useWindowDimensions();
  const { contentWidth } = useContentLayout({ maxWidth: 1200 });
  const { data, isError, isLoading } = useMyStatistics();
  const t = useGT();
  const reducedMotion = useReducedMotion();
  const progress = useSharedValue(0);
  const [compact, setCompact] = React.useState(false);
  const [expandedHeight, setExpandedHeight] = React.useState(STATS_EXPANDED_HEIGHT_FALLBACK);
  const wideCardWidth = (contentWidth - STATS_EXPANDED_GAP * 3) / 4;
  const expandedColumns =
    wideCardWidth >= STATS_MIN_WIDE_CARD_WIDTH * Math.max(1, fontScale) ? 4 : 2;
  const expandedWidth =
    (contentWidth - STATS_EXPANDED_GAP * (expandedColumns - 1)) / expandedColumns;
  const compactWidth = (contentWidth - STATS_COMPACT_GAP * 3) / 4;
  const expandedRows = 4 / expandedColumns;
  const expandedGridHeight =
    expandedHeight * expandedRows + STATS_EXPANDED_GAP * (expandedRows - 1);
  const stats = React.useMemo<StatEntry[]>(
    () => [
      {
        key: "wishlists",
        label: t("Wishlists"),
        value: data?.wishlists_count ?? 0,
        icon: ListChecks,
      },
      {
        key: "total-items",
        label: t("Total Items"),
        value: data?.total_items_count ?? 0,
        icon: Package,
      },
      {
        key: "reserved",
        label: t("Reserved"),
        value: data?.reserved_items_count ?? 0,
        icon: LockKeyhole,
      },
      {
        key: "purchased",
        label: t("Purchased"),
        value: data?.purchased_items_count ?? 0,
        icon: ShoppingBag,
      },
    ],
    [
      data?.purchased_items_count,
      data?.reserved_items_count,
      data?.total_items_count,
      data?.wishlists_count,
      t,
    ],
  );

  // The grid is exactly as tall as the cards it holds at every point of the
  // fold, so shrinking it pulls the list content below up in the same frame.
  const gridStyle = useAnimatedStyle(
    () => ({
      height: expandedGridHeight + (STATS_COMPACT_HEIGHT - expandedGridHeight) * progress.get(),
    }),
    [expandedGridHeight],
  );

  const handleExpandedHeight = React.useCallback((height: number) => {
    setExpandedHeight((current) => (Math.abs(current - height) > 0.5 ? height : current));
  }, []);

  const toggle = React.useCallback(() => {
    const next = !compact;
    progress.set(
      withTiming(next ? 1 : 0, {
        duration: reducedMotion ? 0 : motionDuration.normal,
        easing: STATS_FOLD_EASING,
      }),
    );
    React.startTransition(() => {
      setCompact(next);
    });
  }, [compact, progress, reducedMotion]);

  if (isLoading) {
    return (
      <View className="flex-row flex-wrap" style={{ gap: STATS_EXPANDED_GAP }}>
        {[0, 1, 2, 3].map((item) => (
          <Skeleton
            key={item}
            className="rounded-xl"
            style={{ width: expandedWidth, height: expandedHeight }}
          />
        ))}
      </View>
    );
  }

  if (isError || !data) {
    return (
      <View className="rounded-xl border border-border-subtle bg-card-bg p-4">
        <Text className="text-sm text-destructive">{t("Failed to load stats.")}</Text>
      </View>
    );
  }

  return (
    <AnimatedPressableContainer
      accessibilityRole="button"
      accessibilityLabel={t("Toggle wishlist stats view")}
      accessibilityState={{ expanded: !compact }}
      onPress={toggle}
      style={gridStyle}
    >
      {stats.map((stat, index) => (
        <StatCard
          key={stat.key}
          stat={stat}
          index={index}
          compact={compact}
          progress={progress}
          expandedColumns={expandedColumns}
          expandedWidth={expandedWidth}
          expandedHeight={expandedHeight}
          compactWidth={compactWidth}
          onExpandedHeight={index === 0 ? handleExpandedHeight : undefined}
        />
      ))}
    </AnimatedPressableContainer>
  );
}

/**
 * Card shells stay at fixed layout bounds and morph purely via GPU transforms
 * (translateX/translateY/scaleX/scaleY), while the two unscaled content layers
 * follow the card's center and cross-fade, so folding triggers zero Yoga
 * relayouts on the 4 stat cards.
 */
const StatCard = React.memo(function StatCard({
  stat,
  index,
  compact,
  progress,
  expandedColumns,
  expandedWidth,
  expandedHeight,
  compactWidth,
  onExpandedHeight,
}: {
  stat: StatEntry;
  index: number;
  compact: boolean;
  progress: SharedValue<number>;
  expandedColumns: number;
  expandedWidth: number;
  expandedHeight: number;
  compactWidth: number;
  onExpandedHeight?: (height: number) => void;
}) {
  const expandedX = (index % expandedColumns) * (expandedWidth + STATS_EXPANDED_GAP);
  const expandedY = Math.floor(index / expandedColumns) * (expandedHeight + STATS_EXPANDED_GAP);
  const compactSlot = expandedColumns === 4 ? index : STATS_COMPACT_SLOTS[index];
  const compactX = compactSlot * (compactWidth + STATS_COMPACT_GAP);
  const dir = I18nManager.isRTL ? -1 : 1;
  const centerTravelX = (compactX + compactWidth / 2 - (expandedX + expandedWidth / 2)) * dir;
  const centerTravelY = STATS_COMPACT_HEIGHT / 2 - (expandedY + expandedHeight / 2);
  const compactScaleX = expandedWidth > 0 ? compactWidth / expandedWidth : 1;
  const compactScaleY = expandedHeight > 0 ? STATS_COMPACT_HEIGHT / expandedHeight : 1;

  const shellStyle = useAnimatedStyle(() => {
    const value = progress.get();
    return {
      transform: [
        { translateX: centerTravelX * value },
        { translateY: centerTravelY * value },
        { scaleX: 1 + (compactScaleX - 1) * value },
        { scaleY: 1 + (compactScaleY - 1) * value },
      ],
    };
  }, [centerTravelX, centerTravelY, compactScaleX, compactScaleY]);

  const expandedContentStyle = useAnimatedStyle(() => {
    const value = progress.get();
    return {
      opacity: interpolate(value, [0, 0.35], [1, 0], Extrapolation.CLAMP),
      transform: [
        { translateX: centerTravelX * value },
        { translateY: centerTravelY * value },
        { scale: interpolate(value, [0, 0.4], [1, 0.92], Extrapolation.CLAMP) },
      ],
    };
  }, [centerTravelX, centerTravelY]);

  const compactContentStyle = useAnimatedStyle(() => {
    const value = progress.get();
    const remaining = 1 - value;
    return {
      opacity: interpolate(value, [0.55, 1], [0, 1], Extrapolation.CLAMP),
      transform: [
        { translateX: -centerTravelX * remaining },
        { translateY: -centerTravelY * remaining },
        { scale: interpolate(value, [0.55, 1], [0.92, 1], Extrapolation.CLAMP) },
      ],
    };
  }, [centerTravelX, centerTravelY]);

  const handleLayout = React.useCallback(
    (event: LayoutChangeEvent) => onExpandedHeight?.(event.nativeEvent.layout.height),
    [onExpandedHeight],
  );

  const shellLayoutStyle = React.useMemo(
    () => ({
      top: expandedY,
      insetInlineStart: expandedX,
      width: expandedWidth,
      height: expandedHeight,
    }),
    [expandedHeight, expandedWidth, expandedX, expandedY],
  );
  const expandedLayoutStyle = React.useMemo(
    () => ({ top: expandedY, insetInlineStart: expandedX, width: expandedWidth }),
    [expandedWidth, expandedX, expandedY],
  );
  const compactLayoutStyle = React.useMemo(
    () => ({
      top: 0,
      insetInlineStart: compactX,
      width: compactWidth,
      height: STATS_COMPACT_HEIGHT,
    }),
    [compactWidth, compactX],
  );

  return (
    <>
      <Animated.View
        pointerEvents="none"
        className="absolute rounded-xl border border-border-subtle bg-card-bg shadow-sm"
        style={[shellLayoutStyle, shellStyle]}
      />
      <Animated.View
        accessibilityElementsHidden={compact}
        importantForAccessibility={compact ? "no-hide-descendants" : "yes"}
        className="absolute flex-row items-center gap-3 p-4"
        onLayout={onExpandedHeight ? handleLayout : undefined}
        style={[expandedLayoutStyle, expandedContentStyle]}
      >
        <StatIcon icon={stat.icon} />
        <View className="min-w-0 flex-1">
          <Text className="text-2xl font-extrabold text-text" style={TABULAR_NUMS}>
            {stat.value}
          </Text>
          {/* Long translations (Hebrew "Wishlists") shrink a little instead of truncating. */}
          <Text
            className="text-sm font-semibold text-text-muted"
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.8}
          >
            {stat.label}
          </Text>
        </View>
      </Animated.View>
      <Animated.View
        accessibilityElementsHidden={!compact}
        importantForAccessibility={compact ? "yes" : "no-hide-descendants"}
        className="absolute flex-row items-center justify-center gap-1.5"
        style={[compactLayoutStyle, compactContentStyle]}
      >
        <StatIcon icon={stat.icon} />
        <Text className="text-sm font-extrabold text-text" numberOfLines={1} style={TABULAR_NUMS}>
          {stat.value}
        </Text>
      </Animated.View>
    </>
  );
});

function StatIcon({ icon }: { icon: LucideIcon }) {
  return (
    <View className="size-10 items-center justify-center rounded-full bg-brand-lighter">
      <Icon as={icon} className="size-4 text-brand" />
    </View>
  );
}

function RowSeparator() {
  return <View className="h-4" />;
}

const WishlistCard = React.memo(function WishlistCard({
  wishlist,
  width,
  onOpen,
  onOpenSheet,
}: {
  wishlist: Wishlist;
  width: number;
  onOpen?: () => void;
  onOpenSheet: (sheet: Exclude<SheetState, null>) => void;
}) {
  const t = useGT();
  const visibilityLabels = React.useMemo(() => getWishlistVisibilityLabels(t), [t]);
  const visibility = wishlist.visibility_type;
  const VisibilityIcon = WISHLIST_VISIBILITY_ICONS[visibility];
  const itemsCount = wishlist.items_count ?? 0;
  const canEdit = wishlist.is_owner || wishlist.can_edit;
  const titleHeight = useTextHeight(40);
  const showMenu = canEdit;
  const isShared = wishlist.is_owner === false;
  const ownerNickname = wishlist.owner_nickname?.trim();
  const sharedLabel = ownerNickname
    ? t("Shared by @{nickname}", { nickname: ownerNickname })
    : t("Shared wishlist");
  const {
    cardRef: menuCardRef,
    triggerRef: menuTriggerRef,
    openMenu,
    onOpenChange: onMenuOpenChange,
    preview: menuPreview,
  } = useDropdownMenuPreview();
  const cardStyle = React.useMemo(() => ({ width }), [width]);
  const titleStyle = React.useMemo(() => ({ minHeight: titleHeight }), [titleHeight]);
  const href = React.useMemo(
    () => ({ pathname: "/wishlists/[id]" as const, params: { id: wishlist.id } }),
    [wishlist.id],
  );
  const imageSource = React.useMemo(
    () => (wishlist.image_url ? { uri: wishlist.image_url } : undefined),
    [wishlist.image_url],
  );
  const handleAddItem = React.useCallback(
    () => onOpenSheet({ type: "addItem", wishlist }),
    [onOpenSheet, wishlist],
  );
  const handleEdit = React.useCallback(
    () => onOpenSheet({ type: "edit", wishlist }),
    [onOpenSheet, wishlist],
  );
  const handleDelete = React.useCallback(
    () => onOpenSheet({ type: "delete", wishlist }),
    [onOpenSheet, wishlist],
  );
  return (
    <View style={cardStyle}>
      <DropdownMenu className="relative" onOpenChange={onMenuOpenChange}>
        <View ref={menuCardRef} collapsable={false}>
          <ZoomLink href={href} accessibilityLabel={t('Open "{title}"', { title: wishlist.title })}>
            <AnimatedPressable
              accessibilityRole="button"
              accessibilityLabel={t('Open "{title}"', {
                title: wishlist.title,
              })}
              onLongPress={showMenu ? openMenu : undefined}
              onPress={onOpen}
              className="overflow-hidden rounded-xl border border-border-subtle bg-card-bg shadow-sm"
              pressedScale={0.98}
            >
              <View className="h-30 items-center justify-center overflow-hidden">
                <View
                  className={cn("absolute inset-0", getWishlistAccentClass(wishlist.accent_type))}
                />
                {imageSource ? (
                  <StyledImage
                    source={imageSource}
                    contentFit="cover"
                    cachePolicy="memory-disk"
                    recyclingKey={wishlist.id}
                    className="absolute inset-0 size-full"
                  />
                ) : (
                  <Icon as={Gift} className="size-10 text-white/85" />
                )}
                <View className="absolute inset-0 bg-black/10" />
                {isShared ? (
                  <Badge
                    variant="secondary"
                    className="absolute start-3 top-3 flex-row border-white/30 bg-white/80"
                    accessibilityLabel={sharedLabel}
                  >
                    <Icon as={Link2} className="size-3 text-text" />
                    <Text className="text-xs font-bold text-text">{t("Shared")}</Text>
                  </Badge>
                ) : null}
              </View>

              <View className="gap-3 px-4 pb-4 pt-3">
                <View className="min-h-11 flex-row items-start justify-between gap-3">
                  <View className="min-w-0 flex-1 gap-1">
                    <Text
                      className="text-base font-bold leading-5 text-text"
                      style={titleStyle}
                      numberOfLines={2}
                    >
                      {wishlist.title}
                    </Text>
                    <PendingSync id={wishlist.id} />
                  </View>

                  {/* Holds the row's room for the add button drawn over the card below. */}
                  {canEdit ? <View className="size-10" /> : null}
                </View>

                <View className="flex-row items-center justify-between gap-3">
                  <Text className="text-sm text-text-muted">
                    {itemsCount === 1 ? t("1 item") : t("{count} items", { count: itemsCount })}
                  </Text>
                  <View className="flex-row items-center gap-1.5">
                    <Icon as={VisibilityIcon} className="size-3.5 text-text-muted" />
                    <Text className="text-sm text-text-muted">{visibilityLabels[visibility]}</Text>
                  </View>
                </View>
              </View>
            </AnimatedPressable>
          </ZoomLink>
          {/* A sibling of the card's link, not a child, so screen readers reach it on its
              own. Sits where the placeholder in the title row leaves room. */}
          {canEdit ? (
            <View className="absolute end-4 top-[132px]">
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t('Add item to "{title}"', { title: wishlist.title })}
                onPress={handleAddItem}
                hitSlop={4}
                className="size-10 items-center justify-center rounded-full border border-glass-border bg-brand-lighter active:bg-brand-alpha-12 active:opacity-80"
              >
                <Icon as={Plus} className="size-5 text-brand" />
              </Pressable>
            </View>
          ) : null}
        </View>
        {showMenu ? (
          <DropdownMenuTrigger asChild>
            <Pressable
              ref={menuTriggerRef}
              pointerEvents="none"
              // Only anchors the long-press menu: nothing for a screen reader to land on.
              accessible={false}
              accessibilityElementsHidden
              importantForAccessibility="no-hide-descendants"
              className="absolute inset-0 opacity-0"
            />
          </DropdownMenuTrigger>
        ) : null}
        <DropdownMenuContent backdrop="blur" preview={menuPreview} sideOffset={10}>
          {canEdit ? (
            <DropdownMenuItem layout="action" textValue={t("Edit")} onPress={handleEdit}>
              <Text className="flex-1">{t("Edit")}</Text>
              <Icon as={Pencil} className="ms-auto size-4 text-text-muted" />
            </DropdownMenuItem>
          ) : null}
          {wishlist.is_owner ? (
            <DropdownMenuItem
              layout="action"
              variant="destructive"
              textValue={t("Delete")}
              onPress={handleDelete}
            >
              <Text className="flex-1">{t("Delete")}</Text>
              <Icon as={Trash2} className="ms-auto size-4 text-destructive" />
            </DropdownMenuItem>
          ) : null}
        </DropdownMenuContent>
      </DropdownMenu>
    </View>
  );
});
