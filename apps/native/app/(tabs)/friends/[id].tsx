import { AnimatedPressable } from "@/components/ui/animated-pressable";
import { FloatingBackButton } from "@/components/ui/floating-back-button";
import { Icon } from "@/components/ui/icon";
import { StyledFlashList } from "@/components/ui/styled-flash-list";
import { StatusBarScrim } from "@/components/ui/status-bar-scrim";
import { StyledImage } from "@/components/ui/styled-image";
import { Text } from "@/components/ui/text";
import { ZoomLink } from "@/components/ui/zoom-link";
import { useProfilesByIds } from "@/hooks/use-friends";
import { useInfiniteListData } from "@/hooks/use-infinite-page";
import { useScrollChrome } from "@/hooks/use-scroll-chrome";
import { useInfiniteFriendWishlists } from "@/hooks/use-wishlists";
import { chunkRows, useFloatingBackButtonContentPadding } from "@/lib/layout";
import {
  WISHLIST_PAGE_SIZE,
  WISHLIST_VISIBILITY_ICONS,
  getWishlistAccentClass,
  getWishlistVisibilityLabels,
} from "@/lib/wishlists";
import { cn } from "@/lib/utils";
import type { Wishlist } from "@wishlist/backend/types/wishlist";
import { Stack, useLocalSearchParams } from "expo-router";
import { Gift } from "lucide-react-native";
import { useGT } from "gt-react-native";
import * as React from "react";
import { View, useWindowDimensions } from "react-native";
import { CardGridSkeleton } from "@/components/ui/list-skeletons";
import { useSafeAreaInsets } from "react-native-safe-area-context";

function RowSeparator() {
  return <View className="h-4" />;
}

function getWishlistRowKey(row: Wishlist[]) {
  return row.map((wishlist) => wishlist.id).join(":");
}

export default function FriendWishlistsScreen() {
  const t = useGT();
  const insets = useSafeAreaInsets();
  const paddingBottom = useFloatingBackButtonContentPadding();
  const { backButtonHidden, onScroll } = useScrollChrome();
  const { width } = useWindowDimensions();
  const { id } = useLocalSearchParams<{ id?: string | string[] }>();
  const friendId = Array.isArray(id) ? (id[0] ?? "") : (id ?? "");
  const wishlistsQuery = useInfiniteFriendWishlists(friendId, {}, WISHLIST_PAGE_SIZE);
  const profileQuery = useProfilesByIds(friendId ? [friendId] : []);
  const profile = profileQuery.data?.[0];
  const friendName = profile?.display_name || profile?.nickname;
  const { items: wishlists, loadMore: loadMoreWishlists } = useInfiniteListData(wishlistsQuery);
  const contentWidth = Math.min(width - 32, 900);
  const gridGap = width >= 768 ? 18 : 14;
  const columns = width >= 820 ? 2 : 1;
  const cardWidth = columns === 2 ? (contentWidth - gridGap) / 2 : contentWidth;
  const rows = React.useMemo(() => chunkRows(wishlists, columns), [columns, wishlists]);
  const listExtraData = React.useMemo(
    () => ({ cardWidth, contentWidth, gridGap }),
    [cardWidth, contentWidth, gridGap],
  );
  const contentContainerStyle = React.useMemo(
    () => ({ paddingTop: insets.top + 24, paddingBottom }),
    [insets.top, paddingBottom],
  );
  const renderRow = React.useCallback(
    ({ item }: { item: Wishlist[] }) => (
      <View className="flex-row" style={{ alignSelf: "center", gap: gridGap, width: contentWidth }}>
        {item.map((wishlist) => (
          <View key={wishlist.id} style={{ width: cardWidth }}>
            <FriendWishlistCard wishlist={wishlist} />
          </View>
        ))}
      </View>
    ),
    [cardWidth, contentWidth, gridGap],
  );

  return (
    <>
      <Stack.Screen options={{ title: friendName || t("Friend's Wishlists") }} />
      <View className="flex-1 bg-bg">
        <StyledFlashList
          onRefresh={() => wishlistsQuery.refetch()}
          progressViewOffset={insets.top + 24}
          data={wishlistsQuery.isLoading || wishlistsQuery.isError ? [] : rows}
          renderItem={renderRow}
          keyExtractor={getWishlistRowKey}
          className="flex-1"
          contentContainerStyle={contentContainerStyle}
          onScroll={onScroll}
          scrollEventThrottle={16}
          ItemSeparatorComponent={RowSeparator}
          onEndReached={loadMoreWishlists}
          isLoadingMore={wishlistsQuery.isFetchingNextPage}
          ListHeaderComponent={
            <View className="gap-5 self-center pb-5" style={{ width: contentWidth }}>
              <View className="flex-row items-center justify-between gap-3">
                <View className="min-w-0 flex-1">
                  <Text className="text-2xl font-extrabold text-text" numberOfLines={1}>
                    {/* A blank line while loading holds the row's height without flashing the fallback. */}
                    {friendName || (profileQuery.isLoading ? " " : t("Friend's Wishlists"))}
                  </Text>
                </View>
                <Text className="shrink-0 text-sm font-semibold text-text-muted">
                  {wishlists.length === 1
                    ? t("{count} wishlist", { count: wishlists.length })
                    : t("{count} wishlists", { count: wishlists.length })}
                </Text>
              </View>
            </View>
          }
          ListFooterComponent={
            <View className="self-center" style={{ width: contentWidth }}>
              {wishlistsQuery.isLoading ? (
                <CardGridSkeleton cardWidth={cardWidth} gridGap={gridGap} />
              ) : null}
              {wishlistsQuery.isError ? (
                <Text className="text-center text-sm font-semibold text-destructive">
                  {t("Failed to load wishlists.")}
                </Text>
              ) : null}
              {!wishlistsQuery.isLoading && !wishlistsQuery.isError && wishlists.length === 0 ? (
                <Text className="text-center text-sm font-semibold text-text-muted">
                  {t("This friend has no visible wishlists.")}
                </Text>
              ) : null}
            </View>
          }
          extraData={listExtraData}
        />

        <StatusBarScrim />
        <FloatingBackButton scrolledAway={backButtonHidden} />
      </View>
    </>
  );
}

const FriendWishlistCard = React.memo(function FriendWishlistCard({
  wishlist,
}: {
  wishlist: Wishlist;
}) {
  const t = useGT();
  const visibilityLabels = React.useMemo(() => getWishlistVisibilityLabels(t), [t]);
  const VisibilityIcon = WISHLIST_VISIBILITY_ICONS[wishlist.visibility_type];

  return (
    <ZoomLink
      href={{ pathname: "/friends/wishlist/[id]", params: { id: wishlist.id } }}
      accessibilityLabel={t('Open "{title}"', { title: wishlist.title })}
    >
      <AnimatedPressable
        accessibilityRole="button"
        accessibilityLabel={t('Open "{title}"', { title: wishlist.title })}
        className="overflow-hidden rounded-xl border border-border-subtle bg-card-bg shadow-sm"
        pressedScale={0.99}
      >
        <View className="h-30 items-center justify-center overflow-hidden">
          <View className={cn("absolute inset-0", getWishlistAccentClass(wishlist.accent_type))} />
          {wishlist.image_url ? (
            <StyledImage
              source={{ uri: wishlist.image_url }}
              contentFit="cover"
              className="absolute inset-0 size-full"
            />
          ) : (
            <Icon as={Gift} className="size-10 text-white/85" />
          )}
          <View className="absolute inset-0 bg-black/10" />
        </View>

        <View className="gap-3 px-4 pb-4 pt-3">
          <Text className="min-h-10 text-[15px] font-bold leading-5 text-text" numberOfLines={2}>
            {wishlist.title}
          </Text>
          <View className="flex-row items-center justify-between gap-3">
            <Text className="text-sm font-semibold text-text-muted">
              {(wishlist.items_count ?? 0) === 1
                ? t("1 item")
                : t("{count} items", { count: wishlist.items_count ?? 0 })}
            </Text>
            <View className="flex-row items-center gap-1.5">
              <Icon as={VisibilityIcon} className="size-3.5 text-text-muted" />
              <Text className="text-sm font-semibold text-text-muted">
                {visibilityLabels[wishlist.visibility_type]}
              </Text>
            </View>
          </View>
        </View>
      </AnimatedPressable>
    </ZoomLink>
  );
});
