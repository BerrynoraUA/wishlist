import { InlineState } from "@/components/shared/inline-state";
import { FloatingBackButton } from "@/components/ui/floating-back-button";
import { useSlideOutPanel } from "@/components/ui/slide-out-filter-panel";
import { HeroStatusBar } from "@/components/ui/hero-status-bar";
import { StyledFlashList } from "@/components/ui/styled-flash-list";
import {
  GiftConfirmSheet,
  isPurchaseAction,
  type GiftAction,
  type GiftRequest,
} from "@/components/items/gift-confirm-sheet";
import { StatusBarScrim } from "@/components/ui/status-bar-scrim";
import { WishlistItemDeleteSheet } from "@/components/wishlist-details/sheets/wishlist-item-delete-sheet";
import { WishlistItemDetailSheet } from "@/components/wishlist-details/sheets/wishlist-item-detail-sheet";
import { WishlistItemCreateEditSheet } from "@/components/wishlist-details/sheets/wishlist-item-create-edit-sheet";
import { SaveItemToWishlistsSheet } from "@/components/wishlist-details/sheets/save-item-to-wishlists-sheet";
import { WishlistItemHeader } from "@/components/wishlist-details/wishlist-item-header";
import { WishlistItemCard } from "@/components/wishlist-details/wishlist-item-card";
import { useShowOwnReservations } from "@/hooks/use-own-reservations";
import { useScrollChrome } from "@/hooks/use-scroll-chrome";
import {
  useUserGuideStepCompletion,
  useUserGuideTargetRegistration,
} from "@/components/user-guide/user-guide-provider";
import { USER_GUIDE_STEP_IDS } from "@/components/user-guide/user-guide-config";
import {
  wishlistItemFilterBarHasActiveFilters,
  WishlistItemFilterBar,
  type WishlistItemFilterState,
} from "@/components/wishlist-details/wishlist-item-filter-bar";
import { WishlistDeleteSheet } from "@/components/wishlists/sheets/wishlist-delete-sheet";
import { WishlistCreateEditSheet } from "@/components/wishlists/sheets/wishlist-create-edit-sheet";
import {
  ShareFeedbackSheet,
  type ShareFeedback,
} from "@/components/wishlists/sheets/share-feedback-sheet";
import { WishlistShareSheet } from "@/components/wishlists/sheets/wishlist-share-sheet";
import { WishlistGrantAccessSheet } from "@/components/wishlists/sheets/wishlist-grant-access-sheet";
import { createWishlistShareToken } from "@/api/share";
import { useCheckFriendship, useProfilesByIds } from "@/hooks/use-friends";
import { useInfiniteListData } from "@/hooks/use-infinite-page";
import { useProGate } from "@/hooks/use-pro-gate";
import {
  useItemVotes,
  useInfiniteWishlistItems,
  useToggleItemBought,
  useToggleItemReservation,
  useToggleItemVote,
} from "@/hooks/use-items";
import { useCurrentUserId } from "@/hooks/use-user";
import { useWishlistById } from "@/hooks/use-wishlists";
import { errorMessage } from "@/lib/errors";
import {
  EMPTY_ITEM_FILTERS,
  WISHLIST_ITEMS_PAGE_SIZE,
  optimisticallyToggleItemBought,
  optimisticallyToggleItemReservation,
  toItemQueryParams,
  updateItemIfSelected,
} from "@/lib/items";
import { isNotFoundError } from "@/lib/errors";
import { chunkRows, useContentLayout, useFloatingBackButtonContentPadding } from "@/lib/layout";
import { AnimatedListCard, useListCardRemoval } from "@/lib/card-motion";
import type { Item } from "@wishlist/backend/types/item";
import type { FlashListRef } from "@shopify/flash-list";
import { WishlistVisibility, type Wishlist } from "@wishlist/backend/types/wishlist";
import { Redirect, Stack, useLocalSearchParams, useRouter } from "expo-router";
import { useGT } from "gt-react-native";
import * as React from "react";
import { type NativeScrollEvent, type NativeSyntheticEvent, View } from "react-native";
import { CardGridSkeleton, DetailSkeleton } from "@/components/ui/list-skeletons";
import { useSafeAreaInsets } from "react-native-safe-area-context";

const SHARE_BASE_URL = (process.env.EXPO_PUBLIC_WEB_URL ?? "https://wishlane.net").replace(
  /\/$/,
  "",
);

type SheetState =
  | { type: "edit"; item: Item }
  | { type: "detail"; item: Item }
  | { type: "save"; item: Item }
  | { type: "delete"; item: Item }
  | ({ type: "gift" } & GiftRequest)
  | { type: "editWishlist"; wishlist: Wishlist }
  | { type: "deleteWishlist"; wishlist: Wishlist }
  | { type: "grantAccess"; wishlist: Wishlist }
  | null;

type WishlistItemListRow = Item[];

function getItemRowKey(row: WishlistItemListRow) {
  return row.map((entry) => entry.id).join(":");
}

export default function WishlistDetailScreen() {
  const t = useGT();
  const router = useRouter();
  const screenRef = React.useRef<View>(null);
  const { isGated, openPaywall } = useProGate();
  const insets = useSafeAreaInsets();
  const paddingBottom = useFloatingBackButtonContentPadding();
  const { id } = useLocalSearchParams<{ id?: string | string[] }>();
  const rawId = Array.isArray(id) ? (id[0] ?? "") : (id ?? "");
  const wishlistId = rawId === "index" ? "" : rawId;
  const wishlistQuery = useWishlistById(wishlistId);
  const wishlist = wishlistQuery.data;
  const currentUser = useCurrentUserId();
  const [filters, setFilters] = React.useState<WishlistItemFilterState>(EMPTY_ITEM_FILTERS);
  const {
    open: filtersOpen,
    setOpen: setFiltersOpen,
    progress: filtersProgress,
  } = useSlideOutPanel();
  const [debouncedSearch, setDebouncedSearch] = React.useState("");
  const [sheet, setSheet] = React.useState<SheetState>(null);
  const [shareFeedback, setShareFeedback] = React.useState<ShareFeedback>(null);
  const [shareLink, setShareLink] = React.useState<string | null>(null);
  const [shareWishlist, setShareWishlist] = React.useState<Wishlist | null>(null);
  const [shareGuideCompletionPending, setShareGuideCompletionPending] = React.useState(false);
  const canEditWishlist = Boolean(wishlist?.is_owner || wishlist?.can_edit);
  const friendshipCheckUserId =
    !canEditWishlist && currentUser.data && wishlist?.user_id ? wishlist.user_id : "";
  const friendshipQuery = useCheckFriendship(friendshipCheckUserId);

  React.useEffect(() => {
    const timeout = setTimeout(() => setDebouncedSearch(filters.search), 300);
    return () => clearTimeout(timeout);
  }, [filters.search]);

  const itemQueryParams = React.useMemo(
    () => toItemQueryParams(filters, debouncedSearch),
    [debouncedSearch, filters],
  );

  const itemsQuery = useInfiniteWishlistItems(
    wishlistId,
    itemQueryParams,
    WISHLIST_ITEMS_PAGE_SIZE,
  );
  const { items, loadMore: loadMoreItems } = useInfiniteListData(itemsQuery);
  const itemIds = React.useMemo(() => items.map((item) => item.id), [items]);
  const votesQuery = useItemVotes(itemIds);
  const toggleVote = useToggleItemVote();
  const toggleReservation = useToggleItemReservation();
  const toggleBought = useToggleItemBought();
  // The mutation results get a new identity once their observers subscribe after mount;
  // depending on them re-rendered every item row right as the screen was opening.
  const { mutate: mutateVote } = toggleVote;
  const { mutate: mutateReservation } = toggleReservation;
  const { mutate: mutateBought } = toggleBought;
  // The item each toggle is in flight for, so only that card shows it pending.
  const reservingItemId = toggleReservation.isPending
    ? toggleReservation.variables?.itemId
    : undefined;
  const buyingItemId = toggleBought.isPending ? toggleBought.variables?.itemId : undefined;
  const completeShareStep = useUserGuideStepCompletion(USER_GUIDE_STEP_IDS.shareWishlist);
  const { activeTargetId, requestMeasure } = useUserGuideTargetRegistration();
  const canSeeOwnReservations = useShowOwnReservations();
  const isOwner = Boolean(wishlist?.is_owner);
  const showOwnerReservation = isOwner && canSeeOwnReservations;
  const hideOthersReservation = isOwner && !canSeeOwnReservations;
  // Hidden reservations also hide the actions, except on gifts you reserved yourself.
  const listHasActions =
    !hideOthersReservation ||
    items.some((item) => Boolean(item.reserved_by) && item.reserved_by === currentUser.data);
  const showReservers = Boolean(wishlist && (!canEditWishlist || showOwnerReservation));
  const reservedByIds = React.useMemo(
    () =>
      showReservers
        ? [
            ...new Set(
              items.map((item) => item.reserved_by).filter((value): value is string => !!value),
            ),
          ]
        : [],
    [items, showReservers],
  );
  const profilesQuery = useProfilesByIds(reservedByIds);
  const profileNamesById = React.useMemo(() => {
    const entries =
      profilesQuery.data?.map(
        (profile) =>
          [profile.id, profile.display_name || profile.nickname || t("Someone")] as const,
      ) ?? [];

    return new Map(entries);
  }, [profilesQuery.data, t]);
  // Until the hero is measured the scrim stays away, so it can't cut across it.
  const [heroHeight, setHeroHeight] = React.useState(Number.POSITIVE_INFINITY);
  const {
    backButtonHidden,
    heroVisible,
    onScroll: onChromeScroll,
    scrimVisible,
  } = useScrollChrome(heroHeight - insets.top);
  const handleScroll = React.useCallback(
    (event: NativeSyntheticEvent<NativeScrollEvent>) => {
      onChromeScroll(event);
      if (activeTargetId && !activeTargetId.startsWith("nav-")) requestMeasure();
    },
    [activeTargetId, onChromeScroll, requestMeasure],
  );
  const filtersActive = wishlistItemFilterBarHasActiveFilters(filters);
  const hasAnyItems = (wishlist?.items_count ?? 0) > 0;
  const { contentWidth, contentStyle, gridGap, columns, cardWidth, insetLeft, insetRight } =
    useContentLayout({
      maxWidth: 1200,
      minCardWidth: 250,
      maxColumns: 4,
    });
  const showDiscountBadge = !canEditWishlist && Boolean(friendshipQuery.data);
  const listRef = React.useRef<FlashListRef<WishlistItemListRow>>(null);
  const visibleItemIds = React.useMemo(() => items.map((item) => item.id), [items]);
  const { exitingIds, removedIds } = useListCardRemoval(
    "item",
    () => listRef.current?.prepareForLayoutAnimationRender(),
    visibleItemIds,
  );
  const itemRows = React.useMemo(
    () =>
      chunkRows(
        items.filter((item) => !removedIds.has(item.id)),
        columns,
      ),
    [columns, items, removedIds],
  );
  const itemListData = React.useMemo<WishlistItemListRow[]>(
    () => (itemsQuery.isLoading ? [] : itemRows),
    [itemRows, itemsQuery.isLoading],
  );
  const listExtraData = React.useMemo(
    () => ({ cardWidth, contentStyle, exitingIds, gridGap }),
    [cardWidth, contentStyle, exitingIds, gridGap],
  );
  const contentContainerStyle = React.useMemo(() => ({ paddingBottom }), [paddingBottom]);

  function updateFilters(patch: Partial<WishlistItemFilterState>) {
    setFilters((current) => ({ ...current, ...patch }));
  }

  function resetFilters() {
    setFilters(EMPTY_ITEM_FILTERS);
    setDebouncedSearch("");
  }

  const handleShareWishlist = React.useCallback(async () => {
    if (!wishlist) return;
    try {
      const token = await createWishlistShareToken(wishlist.id);
      const link = `${SHARE_BASE_URL}/share?token=${encodeURIComponent(token)}`;
      setShareWishlist(wishlist);
      setShareLink(link);
      setShareGuideCompletionPending(true);
    } catch (error) {
      setShareFeedback({
        variant: "error",
        title: t("Share failed"),
        description: errorMessage(error, t("Could not create share link.")),
      });
      setShareGuideCompletionPending(false);
    }
  }, [t, wishlist]);

  function handleToggleSelectedReservation(itemId: string) {
    if (sheet?.type !== "detail" || sheet.item.id !== itemId) return;

    const previousItem = sheet.item;
    setSheet({
      type: "detail",
      item: optimisticallyToggleItemReservation(previousItem, currentUser.data),
    });
    toggleReservation.mutate(itemId, {
      onError: () =>
        setSheet((current) =>
          current?.type === "detail"
            ? {
                type: "detail",
                item: updateItemIfSelected(current.item, itemId, () => previousItem),
              }
            : current,
        ),
      onSuccess: (item) =>
        setSheet((current) =>
          current?.type === "detail" && current.item.id === itemId
            ? { type: "detail", item: { ...current.item, ...item } }
            : current,
        ),
    });
  }

  function handleToggleSelectedBought(itemId: string) {
    if (sheet?.type !== "detail" || sheet.item.id !== itemId) return;

    const previousItem = sheet.item;
    setSheet({
      type: "detail",
      item: optimisticallyToggleItemBought(previousItem, currentUser.data),
    });
    toggleBought.mutate(itemId, {
      onError: () =>
        setSheet((current) =>
          current?.type === "detail"
            ? {
                type: "detail",
                item: updateItemIfSelected(current.item, itemId, () => previousItem),
              }
            : current,
        ),
      onSuccess: (item) =>
        setSheet((current) =>
          current?.type === "detail" && current.item.id === itemId
            ? { type: "detail", item: { ...current.item, ...item } }
            : current,
        ),
    });
  }

  // Header and filters live in the list header rather than as list rows: it flows above
  // the recycled cells, so when the filter panel animates its height the cells slide
  // with it on the UI thread. As rows, FlashList would only reposition them after
  // re-measuring — a beat behind the panel, and in jumps.
  const listHeader = wishlist ? (
    <View>
      <View onLayout={(event) => setHeroHeight(event.nativeEvent.layout.height)}>
        <WishlistItemHeader
          wishlist={wishlist}
          isOwner={wishlist.is_owner}
          onEdit={canEditWishlist ? () => setSheet({ type: "editWishlist", wishlist }) : undefined}
          onDelete={
            wishlist.is_owner ? () => setSheet({ type: "deleteWishlist", wishlist }) : undefined
          }
          // Matches create_wishlist_share_token: anyone may share a public list, only the owner others.
          onShare={
            wishlist.is_owner || wishlist.visibility_type === WishlistVisibility.Public
              ? handleShareWishlist
              : undefined
          }
          onManageAccess={
            wishlist.is_owner
              ? () => {
                  if (isGated) {
                    openPaywall();
                    return;
                  }
                  setSheet({ type: "grantAccess", wishlist });
                }
              : undefined
          }
          manageAccessLocked={isGated}
        />
      </View>
      <View className="z-2 bg-bg pb-4 pt-4">
        <View className="max-w-300" style={contentStyle}>
          <WishlistItemFilterBar
            filters={filters}
            itemsCount={wishlist.items_count ?? 0}
            onChange={updateFilters}
            onReset={resetFilters}
            open={filtersOpen}
            progress={filtersProgress}
            onOpenChange={setFiltersOpen}
          />
        </View>
      </View>
    </View>
  ) : null;

  const rowStyle = React.useMemo(() => [contentStyle, { gap: gridGap }], [contentStyle, gridGap]);
  const cardSlotStyle = React.useMemo(() => ({ width: cardWidth }), [cardWidth]);
  const handlePressItem = React.useCallback((entry: Item) => {
    setSheet({ type: "detail", item: entry });
  }, []);
  const handleEditItem = React.useCallback((entry: Item) => {
    setSheet({ type: "edit", item: entry });
  }, []);
  const handleDeleteItem = React.useCallback((entry: Item) => {
    setSheet({ type: "delete", item: entry });
  }, []);
  const handleToggleVote = React.useCallback(
    (itemId: string) => {
      mutateVote(itemId);
    },
    [mutateVote],
  );
  const handleGiftAction = React.useCallback((entry: Item, action: GiftAction) => {
    setSheet({ type: "gift", action, item: entry });
  }, []);

  const renderItemRow = React.useCallback(
    ({ item }: { item: WishlistItemListRow }) => (
      <View className="flex-row" style={rowStyle}>
        {item.map((entry) => (
          <AnimatedListCard
            kind="item"
            id={entry.id}
            key={entry.id}
            exiting={exitingIds.has(entry.id)}
            style={cardSlotStyle}
          >
            <WishlistItemCard
              item={entry}
              width={cardWidth}
              currentUserId={currentUser.data}
              isOwner={canEditWishlist}
              showDiscountBadge={showDiscountBadge}
              showOwnerReservation={showOwnerReservation}
              hideOthersReservation={hideOthersReservation}
              reserveActionsSpace={listHasActions}
              reservedByName={
                entry.reserved_by ? profileNamesById.get(entry.reserved_by) : undefined
              }
              voteCount={votesQuery.data?.counts[entry.id] ?? 0}
              hasVoted={votesQuery.data?.userVotes.has(entry.id) ?? false}
              onPress={handlePressItem}
              onEdit={canEditWishlist ? handleEditItem : undefined}
              onDelete={canEditWishlist ? handleDeleteItem : undefined}
              onToggleVote={canEditWishlist ? undefined : handleToggleVote}
              // Owners included: you can mark your own gift reserved or bought.
              onGiftAction={handleGiftAction}
              reservePending={entry.id === reservingItemId}
              boughtPending={entry.id === buyingItemId}
            />
          </AnimatedListCard>
        ))}
      </View>
    ),
    [
      buyingItemId,
      canEditWishlist,
      cardSlotStyle,
      cardWidth,
      currentUser.data,
      exitingIds,
      handleDeleteItem,
      handleEditItem,
      handleGiftAction,
      handlePressItem,
      handleToggleVote,
      hideOthersReservation,
      listHasActions,
      profileNamesById,
      reservingItemId,
      rowStyle,
      showDiscountBadge,
      showOwnerReservation,
      votesQuery.data,
    ],
  );

  if (rawId === "index") {
    return (
      <>
        <Stack.Screen options={{ title: t("Wishlists") }} />
        <Redirect href="/wishlists" />
      </>
    );
  }

  return (
    <>
      <Stack.Screen options={{ title: wishlist?.title ?? t("Wishlist") }} />
      <View ref={screenRef} collapsable={false} className="flex-1 bg-bg">
        {wishlistQuery.isLoading ? (
          <View className="flex-1" style={{ paddingTop: insets.top + 24 }}>
            <View style={contentStyle}>
              <DetailSkeleton width={contentWidth} />
            </View>
          </View>
        ) : wishlistQuery.isError || !wishlist ? (
          <View
            className="flex-1 justify-center"
            style={{ paddingLeft: insetLeft + 16, paddingRight: insetRight + 16 }}
          >
            {wishlistQuery.isError && !isNotFoundError(wishlistQuery.error) ? (
              <InlineState
                message={t("Couldn't load this wishlist. Check your connection.")}
                onRetry={() => void wishlistQuery.refetch()}
              />
            ) : (
              <InlineState
                mascot="magnifying-glass"
                message={t("This wishlist doesn't exist or isn't shared with you.")}
              />
            )}
          </View>
        ) : (
          <StyledFlashList
            progressViewOffset={insets.top}
            onRefresh={() =>
              Promise.all([
                wishlistQuery.refetch(),
                itemsQuery.refetch(),
                votesQuery.refetch(),
                profilesQuery.refetch(),
              ])
            }
            listRef={listRef}
            data={itemsQuery.isError ? [] : itemListData}
            renderItem={renderItemRow}
            keyExtractor={getItemRowKey}
            className="flex-1"
            contentContainerClassName="bg-bg"
            contentContainerStyle={contentContainerStyle}
            onScroll={handleScroll}
            scrollEventThrottle={8}
            ItemSeparatorComponent={ItemRowSeparator}
            onEndReached={loadMoreItems}
            isLoadingMore={itemsQuery.isFetchingNextPage}
            ListHeaderComponent={listHeader}
            ListFooterComponent={
              <View className="gap-5" style={contentStyle}>
                {itemsQuery.isLoading ? (
                  <CardGridSkeleton cardWidth={cardWidth} gridGap={gridGap} />
                ) : null}
                {itemsQuery.isError ? (
                  <InlineState
                    message={t("Couldn't load wishlist items. Check your connection.")}
                    onRetry={() => void itemsQuery.refetch()}
                  />
                ) : null}
                {!itemsQuery.isLoading && !itemsQuery.isError && items.length === 0 ? (
                  <InlineState
                    mascot={
                      filtersActive && hasAnyItems
                        ? "magnifying-glass"
                        : canEditWishlist
                          ? "gift-in-hands"
                          : undefined
                    }
                    message={
                      filtersActive && hasAnyItems
                        ? t("No items match your filters.")
                        : t("No items yet.")
                    }
                    // Only someone who can add items is pointed at the "+" button.
                    pointToCreateButton={canEditWishlist && !(filtersActive && hasAnyItems)}
                    pointerScreenRef={screenRef}
                  />
                ) : null}
              </View>
            }
            extraData={listExtraData}
          />
        )}
        {wishlist ? <HeroStatusBar active={heroVisible} /> : null}
        <StatusBarScrim visible={scrimVisible} />
        <FloatingBackButton scrolledAway={backButtonHidden} />
        {sheet?.type === "edit" ? (
          <WishlistItemCreateEditSheet
            mode="edit"
            wishlistId={wishlistId}
            item={sheet?.type === "edit" ? sheet.item : undefined}
            open={sheet?.type === "edit"}
            onOpenChange={(open) => {
              if (!open) setSheet(null);
            }}
          />
        ) : null}
        {sheet?.type === "editWishlist" ? (
          <WishlistCreateEditSheet
            mode="edit"
            open={sheet?.type === "editWishlist"}
            wishlist={sheet?.type === "editWishlist" ? sheet.wishlist : undefined}
            onOpenChange={(open) => {
              if (!open) setSheet(null);
            }}
          />
        ) : null}
        {sheet?.type === "deleteWishlist" ? (
          <WishlistDeleteSheet
            wishlist={sheet?.type === "deleteWishlist" ? sheet.wishlist : null}
            onOpenChange={(open) => {
              if (!open) setSheet(null);
            }}
            onDeleted={() => router.replace("/wishlists")}
          />
        ) : null}
        {sheet?.type === "grantAccess" ? (
          <WishlistGrantAccessSheet
            open={sheet?.type === "grantAccess"}
            wishlistId={sheet?.type === "grantAccess" ? sheet.wishlist.id : ""}
            wishlistTitle={sheet?.type === "grantAccess" ? sheet.wishlist.title : ""}
            onOpenChange={(open) => {
              if (!open) {
                setSheet(null);
              }
            }}
          />
        ) : null}
        {shareFeedback !== null ? (
          <ShareFeedbackSheet
            feedback={shareFeedback}
            onOpenChange={(open) => {
              if (!open) {
                setShareFeedback(null);
              }
            }}
          />
        ) : null}
        {shareWishlist !== null && shareLink !== null ? (
          <WishlistShareSheet
            wishlist={shareWishlist}
            link={shareLink}
            onOpenChange={(open) => {
              if (!open) {
                const shouldCompleteShareStep = shareGuideCompletionPending;

                setShareWishlist(null);
                setShareLink(null);
                setShareGuideCompletionPending(false);

                if (shouldCompleteShareStep) {
                  completeShareStep();
                }
              }
            }}
          />
        ) : null}
        {sheet?.type === "detail" ? (
          <WishlistItemDetailSheet
            item={sheet?.type === "detail" ? sheet.item : null}
            currentUserId={currentUser.data}
            isOwner={canEditWishlist}
            showOwnerReservation={showOwnerReservation}
            hideOthersReservation={hideOthersReservation}
            reservedByName={
              sheet?.type === "detail" && sheet.item.reserved_by
                ? profileNamesById.get(sheet.item.reserved_by)
                : undefined
            }
            reservePending={sheet?.type === "detail" && sheet.item.id === reservingItemId}
            boughtPending={sheet?.type === "detail" && sheet.item.id === buyingItemId}
            onClose={() => setSheet(null)}
            onEdit={canEditWishlist ? (item) => setSheet({ type: "edit", item }) : undefined}
            onDelete={canEditWishlist ? (item) => setSheet({ type: "delete", item }) : undefined}
            onSaveToWishlist={
              canEditWishlist ? undefined : (item) => setSheet({ type: "save", item })
            }
            onToggleReserve={handleToggleSelectedReservation}
            onToggleBought={handleToggleSelectedBought}
          />
        ) : null}
        {sheet?.type === "gift" ? (
          <GiftConfirmSheet
            request={sheet}
            onClose={() => setSheet(null)}
            onConfirm={({ action, item }) => {
              const mutate = isPurchaseAction(action) ? mutateBought : mutateReservation;
              mutate(item.id);
            }}
          />
        ) : null}
        {sheet?.type === "save" ? (
          <SaveItemToWishlistsSheet
            item={sheet?.type === "save" ? sheet.item : null}
            onClose={() => setSheet(null)}
          />
        ) : null}
        {sheet?.type === "delete" ? (
          <WishlistItemDeleteSheet
            item={sheet?.type === "delete" ? sheet.item : null}
            onOpenChange={(open) => {
              if (!open) setSheet(null);
            }}
          />
        ) : null}
      </View>
    </>
  );
}

function ItemRowSeparator() {
  return <View className="h-4" />;
}
