import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { cn } from "@/lib/utils";
import type { FriendUpcomingWishlist } from "@wishlist/backend/types/discover";
import { View } from "react-native";

const MAX_AVATARS = 3;

/**
 * One avatar per event, the first in front and the rest fanned out behind it. Decorative:
 * it always sits beside text or a label that names the friends.
 */
export function AvatarStack({ events, size }: { events: FriendUpcomingWishlist[]; size: number }) {
  const shown = events.slice(0, MAX_AVATARS);
  const step = Math.round(size * 0.24);

  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{ width: size + step * (shown.length - 1), height: size }}
    >
      {shown
        .map((event, index) => (
          <Avatar
            key={event.wishlist_id}
            alt={event.friend_name}
            className={cn(
              "absolute",
              shown.length > 1 && "border-[1.5px] border-card-bg dark:border-bg-subtle",
            )}
            style={{
              width: size,
              height: size,
              start: step * index,
              transform: [{ scale: 1 - index * 0.1 }],
            }}
          >
            {event.friend_avatar_url ? (
              <AvatarImage source={{ uri: event.friend_avatar_url }} />
            ) : null}
            <AvatarFallback
              className="bg-brand-lighter"
              initialsClassName="text-[11px] text-brand"
            />
          </Avatar>
        ))
        .reverse()}
    </View>
  );
}
