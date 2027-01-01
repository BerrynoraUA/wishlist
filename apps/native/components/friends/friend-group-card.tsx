import { PendingSync } from "@/components/shared/pending-sync";
import { AnimatedPressable } from "@/components/ui/animated-pressable";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  useDropdownMenuPreview,
} from "@/components/ui/dropdown-menu";
import { Icon } from "@/components/ui/icon";
import { Text } from "@/components/ui/text";
import { getFriendGroupColorClass, getFriendGroupIcon } from "@/lib/friend-groups";
import { useTextHeight } from "@/lib/layout";
import { cn } from "@/lib/utils";
import type { FriendGroup } from "@wishlist/backend/types/friends";
import { MoreHorizontal, Pencil, Trash2 } from "lucide-react-native";
import { useGT } from "gt-react-native";
import * as React from "react";
import { Pressable, View } from "react-native";

export const FriendGroupCard = React.memo(function FriendGroupCard({
  group,
  onOpen,
  onEdit,
  onDelete,
}: {
  group: FriendGroup;
  onOpen: (group: FriendGroup) => void;
  onEdit: (group: FriendGroup) => void;
  onDelete: (group: FriendGroup) => void;
}) {
  const t = useGT();
  const {
    cardRef: menuCardRef,
    triggerRef: menuTriggerRef,
    openMenu,
    onOpenChange: onMenuOpenChange,
    preview: menuPreview,
  } = useDropdownMenuPreview();
  // Room for the name, a two-line description and the member count, so every card is the same
  // height. The two gaps between them do not scale and are added below.
  const textHeight = useTextHeight(80);
  const GroupIcon = getFriendGroupIcon(group.icon);
  const colorClassName = getFriendGroupColorClass(group.color);

  return (
    <DropdownMenu className="relative" onOpenChange={onMenuOpenChange}>
      <View ref={menuCardRef} collapsable={false}>
        <AnimatedPressable
          accessibilityRole="button"
          accessibilityLabel={group.name}
          accessibilityHint={t("Shows the group members")}
          onPress={() => onOpen(group)}
          onLongPress={openMenu}
          pressedScale={0.98}
          className="rounded-xl border border-border-subtle bg-card-bg p-4"
        >
          <View className="flex-row items-start gap-3">
            <View
              className={cn(
                "size-12 items-center justify-center rounded-full",
                colorClassName.surface,
              )}
            >
              <Icon as={GroupIcon} className={cn("size-5", colorClassName.icon)} />
            </View>

            <View className="min-w-0 flex-1 gap-1" style={{ minHeight: textHeight + 8 }}>
              <Text className="text-base font-extrabold text-text" numberOfLines={1}>
                {group.name}
              </Text>
              <PendingSync id={group.id} />
              {group.description ? (
                <Text className="text-sm text-text-muted" numberOfLines={2}>
                  {group.description}
                </Text>
              ) : null}
              <Text className="text-xs font-semibold text-text-muted">
                {group.member_count === 1
                  ? t("1 member")
                  : t("{count} members", { count: group.member_count })}
              </Text>
            </View>

            <AnimatedPressable
              accessibilityRole="button"
              accessibilityLabel={t("Group actions")}
              onPress={(event) => {
                event.stopPropagation();
                void openMenu();
              }}
              hitSlop={4}
              className="size-10 items-center justify-center rounded-full active:bg-bg-muted"
            >
              <Icon as={MoreHorizontal} className="size-5 text-text-muted" />
            </AnimatedPressable>
          </View>
        </AnimatedPressable>
      </View>
      <DropdownMenuTrigger asChild>
        <Pressable
          ref={menuTriggerRef}
          pointerEvents="none"
          className="absolute inset-0 opacity-0"
        />
      </DropdownMenuTrigger>
      <DropdownMenuContent backdrop="blur" preview={menuPreview} sideOffset={10}>
        <DropdownMenuItem layout="action" onPress={() => onEdit(group)}>
          <Text className="flex-1">{t("Edit")}</Text>
          <Icon as={Pencil} className="ms-auto size-4 text-text-muted" />
        </DropdownMenuItem>
        <DropdownMenuItem layout="action" variant="destructive" onPress={() => onDelete(group)}>
          <Text className="flex-1">{t("Delete")}</Text>
          <Icon as={Trash2} className="ms-auto size-4 text-destructive" />
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
});
