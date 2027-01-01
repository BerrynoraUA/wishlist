import { InlineState } from "@/components/shared/inline-state";
import { AnimatedPressable } from "@/components/ui/animated-pressable";
import { FloatingBackButton } from "@/components/ui/floating-back-button";
import { Icon } from "@/components/ui/icon";
import { StyledFlashList } from "@/components/ui/styled-flash-list";
import { StatusBarScrim } from "@/components/ui/status-bar-scrim";
import { StyledImage } from "@/components/ui/styled-image";
import { Text } from "@/components/ui/text";
import { ZoomLink } from "@/components/ui/zoom-link";
import { useFriendProfile, useProfilesByIds } from "@/hooks/use-friends";
import { useInfiniteListData } from "@/hooks/use-infinite-page";
import { useScrollChrome } from "@/hooks/use-scroll-chrome";
import { useInfiniteFriendWishlists } from "@/hooks/use-wishlists";
import { isNotFoundError } from "@/lib/errors";
import {
  chunkRows,
  useContentLayout,
  useFloatingBackButtonContentPadding,
  useTextHeight,
} from "@/lib/layout";
import {
  WISHLIST_PAGE_SIZE,
  WISHLIST_VISIBILITY_ICONS,
  getWishlistAccentClass,
  getWishlistVisibilityLabels,
} from "@/lib/wishlists";
import { cn } from "@/lib/utils";
import type { Wishlist } from "@wishlist/backend/types/wishlist";
import { Stack, useLocalSearchParams } from "expo-router";
import { Footprints, Gift, Ruler, type LucideIcon } from "lucide-react-native";
import { useGT } from "gt-react-native";
import * as React from "react";
import { View } from "react-native";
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
  const { id } = useLocalSearchParams<{ id?: string | string[] }>();
  const friendId = Array.isArray(id) ? (id[0] ?? "") : (id ?? "");
  const wishlistsQuery = useInfiniteFriendWishlists(friendId, {}, WISHLIST_PAGE_SIZE);
  const profileQuery = useProfilesByIds(friendId ? [friendId] : []);
  const profile = profileQuery.data?.[0];
  const friendProfileQuery = useFriendProfile(friendId);
  const friendName = profile?.display_name || profile?.nickname;
  const friendMissing =
    !friendId || (profileQuery.isSuccess && !profile) || isNotFoundError(profileQuery.error);
  const isLoading = profileQuery.isLoading || wishlistsQuery.isLoading;
  const hasError = profileQuery.isError || wishlistsQuery.isError;
  const { items: wishlists, loadMore: loadMoreWishlists } = useInfiniteListData(wishlistsQuery);
  const { contentStyle, gridGap, columns, cardWidth } = useContentLayout({
    maxWidth: 900,
    minCardWidth: 320,
    maxColumns: 2,
  });
  const rows = React.useMemo(() => chunkRows(wishlists, columns), [columns, wishlists]);
  const listExtraData = React.useMemo(
    () => ({ cardWidth, contentStyle, gridGap }),
    [cardWidth, contentStyle, gridGap],
  );
  const contentContainerStyle = React.useMemo(
    () => ({ paddingTop: insets.top + 24, paddingBottom }),
    [insets.top, paddingBottom],
  );
  const refresh = () =>
    Promise.all([profileQuery.refetch(), friendProfileQuery.refetch(), wishlistsQuery.refetch()]);
  const renderRow = React.useCallback(
    ({ item }: { item: Wishlist[] }) => (
      <View className="flex-row" style={[contentStyle, { gap: gridGap }]}>
        {item.map((wishlist) => (
          <View key={wishlist.id} style={{ width: cardWidth }}>
            <FriendWishlistCard wishlist={wishlist} />
          </View>
        ))}
      </View>
    ),
    [cardWidth, contentStyle, gridGap],
  );

  return (
    <>
      <Stack.Screen options={{ title: friendName || t("Friend's Wishlists") }} />
      <View className="flex-1 bg-bg">
        <StyledFlashList
          onRefresh={refresh}
          progressViewOffset={insets.top + 24}
          data={isLoading || hasError || friendMissing ? [] : rows}
          renderItem={renderRow}
          keyExtractor={getWishlistRowKey}
          className="flex-1"
          contentContainerStyle={contentContainerStyle}
          onScroll={onScroll}
          scrollEventThrottle={8}
          ItemSeparatorComponent={RowSeparator}
          onEndReached={loadMoreWishlists}
          isLoadingMore={wishlistsQuery.isFetchingNextPage}
          ListHeaderComponent={
            <View className="pb-5" style={contentStyle}>
              <Text className="text-2xl font-extrabold text-text" numberOfLines={1}>
                {friendName || (profileQuery.isLoading ? " " : t("Friend's Wishlists"))}
              </Text>
              {friendProfileQuery.data ? (
                <FriendSizes
                  height={friendProfileQuery.data.height}
                  shoeSize={friendProfileQuery.data.shoe_size}
                />
              ) : null}
            </View>
          }
          ListFooterComponent={
            <View style={contentStyle}>
              {friendMissing ? (
                <InlineState
                  mascot="magnifying-glass"
                  message={t("We couldn't find this person.")}
                />
              ) : hasError ? (
                <InlineState
                  mascot="sad-alone"
                  message={t("Couldn't load these wishlists. Check your connection.")}
                  onRetry={refresh}
                />
              ) : isLoading ? (
                <CardGridSkeleton cardWidth={cardWidth} gridGap={gridGap} />
              ) : wishlists.length === 0 ? (
                <InlineState
                  mascot="sleeping-bell"
                  message={t("This friend has no visible wishlists.")}
                />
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

function FriendSizes({ height, shoeSize }: { height: number | null; shoeSize: number | null }) {
  const t = useGT();
  if (!height && !shoeSize) return null;

  return (
    <View className="flex-row flex-wrap gap-2 pt-3">
      {height ? <SizeChip icon={Ruler} label={t("Height")} value={`${height} ${t("cm")}`} /> : null}
      {shoeSize ? (
        <SizeChip icon={Footprints} label={t("Shoe size")} value={`${t("EU")} ${shoeSize}`} />
      ) : null}
    </View>
  );
}

function SizeChip({ icon, label, value }: { icon: LucideIcon; label: string; value: string }) {
  return (
    <View
      accessible
      className="flex-row items-center gap-2 rounded-full border border-border-subtle bg-card-bg px-3 py-2"
    >
      <Icon as={icon} className="size-4 text-brand" />
      <Text className="text-sm text-text-muted">{label}</Text>
      <Text className="text-sm font-semibold text-text">{value}</Text>
    </View>
  );
}

const FriendWishlistCard = React.memo(function FriendWishlistCard({
  wishlist,
}: {
  wishlist: Wishlist;
}) {
  const t = useGT();
  const visibilityLabels = React.useMemo(() => getWishlistVisibilityLabels(t), [t]);
  const titleHeight = useTextHeight(40);
  const VisibilityIcon = WISHLIST_VISIBILITY_ICONS[wishlist.visibility_type];

  return (
    <ZoomLink
      href={{ pathname: "/friends/wishlist/[id]", params: { id: wishlist.id } }}
      accessibilityLabel={t('Open "{title}"', { title: wishlist.title })}
    >
      <AnimatedPressable
        accessibilityRole="button"
        accessibilityLabel={t('Open "{title}"', { title: wishlist.title })}
        className="overflow-hidden rounded-xl border border-border-subtle bg-card-bg"
        pressedScale={0.99}
      >
        <View className="h-30 items-center justify-center overflow-hidden">
          <View className={cn("absolute inset-0", getWishlistAccentClass(wishlist.accent_type))} />
          {wishlist.image_url ? (
            <StyledImage
              source={{ uri: wishlist.image_url }}
              contentFit="cover"
              cachePolicy="memory-disk"
              recyclingKey={wishlist.id}
              transition={0}
              className="absolute inset-0 size-full"
            />
          ) : (
            <Icon as={Gift} className="size-10 text-white/85" />
          )}
          <View className="absolute inset-0 bg-black/10" />
        </View>

        <View className="gap-3 px-4 pb-4 pt-3">
          <Text
            className="text-[15px] font-bold leading-5 text-text"
            style={{ minHeight: titleHeight }}
            numberOfLines={2}
          >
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
