import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Text } from "@/components/ui/text";
import type { FriendRequestWithDetails } from "@wishlist/backend/types/friends";
import { useGT } from "gt-react-native";
import { Check } from "lucide-react-native";
import { Icon } from "@/components/ui/icon";
import * as React from "react";
import { ActivityIndicator, View } from "react-native";

export const RequestCard = React.memo(function RequestCard({
  request,
  accepting,
  rejecting,
  accepted = false,
  onAccept,
  onReject,
}: {
  request: FriendRequestWithDetails;
  accepting?: boolean;
  rejecting?: boolean;
  accepted?: boolean;
  onAccept: (requestId: string) => void;
  onReject: (request: FriendRequestWithDetails) => void;
}) {
  const t = useGT();
  const disabled = Boolean(accepting || rejecting);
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

      {accepted ? (
        <View className="h-11 items-center justify-center rounded-lg bg-brand-lighter android:h-12">
          <Icon as={Check} className="size-5 text-brand" />
        </View>
      ) : (
        <View className="flex-row gap-2">
          <Button className="flex-1" disabled={disabled} onPress={() => onAccept(request.id)}>
            {accepting ? (
              <ActivityIndicator colorClassName="accent-primary-foreground" size="small" />
            ) : null}
            <Text>{accepting ? t("Accepting...") : t("Accept")}</Text>
          </Button>
          <Button
            className="flex-1"
            variant="outline"
            disabled={disabled}
            onPress={() => onReject(request)}
          >
            <Text>{rejecting ? t("Declining...") : t("Decline")}</Text>
          </Button>
        </View>
      )}
    </View>
  );
});
