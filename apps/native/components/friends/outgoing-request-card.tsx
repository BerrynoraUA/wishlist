import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Text } from "@/components/ui/text";
import type { FriendRequestWithDetails } from "@wishlist/backend/types/friends";
import { useGT } from "gt-react-native";
import * as React from "react";
import { ActivityIndicator, View } from "react-native";

export const OutgoingRequestCard = React.memo(function OutgoingRequestCard({
  request,
  cancelling,
  onCancel,
}: {
  request: FriendRequestWithDetails;
  cancelling?: boolean;
  onCancel: (requestId: string) => void;
}) {
  const t = useGT();
  const avatarSource = React.useMemo(
    () => (request.avatar_url ? { uri: request.avatar_url } : null),
    [request.avatar_url],
  );

  return (
    <View className="gap-4 rounded-xl border border-border-subtle bg-card-bg p-4">
      <View className="flex-row items-center gap-3">
        <Avatar className="size-12" alt={request.display_name || request.nickname || t("Friend")}>
          {avatarSource ? <AvatarImage source={avatarSource} /> : null}
          <AvatarFallback className="bg-brand-lighter" initialsClassName="text-base text-brand" />
        </Avatar>

        <View className="min-w-0 flex-1 gap-1">
          <Text className="text-base font-extrabold text-text" numberOfLines={1}>
            {request.display_name || t("Friend")}
          </Text>
          {/* Kept even when empty, so every card is the same height. */}
          <Text className="text-sm font-semibold text-text-muted" numberOfLines={1}>
            {request.nickname ? `@${request.nickname}` : " "}
          </Text>
          <Text className="text-xs font-semibold text-text-muted" numberOfLines={1}>
            {request.mutual_friends_count === 1
              ? t("1 mutual friend")
              : t("{mutualCount} mutual friends", {
                  mutualCount: request.mutual_friends_count,
                })}
          </Text>
        </View>
      </View>

      <Button variant="outline" disabled={cancelling} onPress={() => onCancel(request.id)}>
        {cancelling ? <ActivityIndicator colorClassName="accent-brand" size="small" /> : null}
        <Text>{cancelling ? t("Cancelling...") : t("Cancel Request")}</Text>
      </Button>
    </View>
  );
});
