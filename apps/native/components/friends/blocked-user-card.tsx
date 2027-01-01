import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Text } from "@/components/ui/text";
import type { BlockedUser } from "@wishlist/backend/types/friends";
import { useGT } from "gt-react-native";
import * as React from "react";
import { View } from "react-native";

export const BlockedUserCard = React.memo(function BlockedUserCard({
  user,
  isPending,
  onUnblock,
}: {
  user: BlockedUser;
  isPending?: boolean;
  onUnblock: (userId: string) => void;
}) {
  const t = useGT();
  const name = user.display_name || user.nickname || t("Unknown user");
  const avatarSource = React.useMemo(
    () => (user.avatar_url ? { uri: user.avatar_url } : null),
    [user.avatar_url],
  );

  return (
    <View className="gap-4 rounded-xl border border-border-subtle bg-card-bg p-4">
      <View className="flex-row items-center gap-3">
        <Avatar className="size-12 opacity-60" alt={name}>
          {avatarSource ? <AvatarImage source={avatarSource} /> : null}
          <AvatarFallback className="bg-bg-muted" initialsClassName="text-base text-text-muted" />
        </Avatar>

        <View className="min-w-0 flex-1 gap-1">
          <Text className="text-base font-extrabold text-text" numberOfLines={1}>
            {name}
          </Text>
          {/* Kept even when empty, so every card is the same height. */}
          <Text className="text-sm font-semibold text-text-muted" numberOfLines={1}>
            {user.nickname ? `@${user.nickname}` : " "}
          </Text>
          <Text className="text-xs font-semibold text-text-muted" numberOfLines={2}>
            {t("Cannot send you requests or see your wishlists")}
          </Text>
        </View>
      </View>

      <Button variant="outline" disabled={isPending} onPress={() => onUnblock(user.id)}>
        <Text>{t("Unblock")}</Text>
      </Button>
    </View>
  );
});
