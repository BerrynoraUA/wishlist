import { AnimatedPressable } from "@/components/ui/animated-pressable";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { Text } from "@/components/ui/text";
import { ZoomLink } from "@/components/ui/zoom-link";
import type { FriendWithDetails } from "@wishlist/backend/types/friends";
import type { Href } from "expo-router";
import { UserMinus } from "lucide-react-native";
import { useGT } from "gt-react-native";
import { View } from "react-native";

export function FriendCard({
  friend,
  href,
  onRemove,
}: {
  friend: FriendWithDetails;
  /** Where the card opens, with a zoom transition out of it. */
  href: Href;
  onRemove: (friendId: string) => void;
}) {
  const t = useGT();
  const openLabel = t("Open {name}", {
    name: friend.display_name || friend.nickname || t("Friend"),
  });

  return (
    <ZoomLink href={href} accessibilityLabel={openLabel}>
      <AnimatedPressable
        accessibilityRole="button"
        accessibilityLabel={openLabel}
        className="flex-row items-center gap-3 overflow-hidden rounded-xl border border-border-subtle bg-card-bg p-4 shadow-sm"
        pressedScale={0.99}
      >
        <Avatar className="size-12" alt={friend.display_name || friend.nickname || t("Friend")}>
          {friend.avatar_url ? <AvatarImage source={{ uri: friend.avatar_url }} /> : null}
          <AvatarFallback className="bg-brand-lighter" initialsClassName="text-base text-brand" />
        </Avatar>

        <View className="min-w-0 flex-1 gap-1">
          <Text className="text-base font-bold text-text" numberOfLines={1}>
            {friend.display_name || t("Friend")}
          </Text>
          {/* Kept even when empty, so every card is the same height. */}
          <Text className="text-sm text-text-muted" numberOfLines={1}>
            {friend.nickname ? `@${friend.nickname}` : " "}
          </Text>
          <Text className="text-[13px] text-text-light" numberOfLines={1}>
            {friend.wishlists_count === 1
              ? t("1 wishlist · {mutualCount} mutual", {
                  mutualCount: friend.mutual_friends_count,
                })
              : t("{wishlistsCount} wishlists · {mutualCount} mutual", {
                  wishlistsCount: friend.wishlists_count,
                  mutualCount: friend.mutual_friends_count,
                })}
          </Text>
        </View>

        <View className="flex-row items-center gap-1">
          <Button
            variant="ghost"
            size="icon"
            accessibilityLabel={t("Remove friend")}
            onPress={(event) => {
              event.stopPropagation();
              onRemove(friend.friend_id);
            }}
            className="rounded-full"
          >
            <Icon as={UserMinus} className="size-4 text-text-muted" />
          </Button>
        </View>
      </AnimatedPressable>
    </ZoomLink>
  );
}
