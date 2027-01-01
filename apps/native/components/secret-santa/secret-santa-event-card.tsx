import { PendingSync } from "@/components/shared/pending-sync";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  useDropdownMenuPreview,
} from "@/components/ui/dropdown-menu";
import { AnimatedPressable } from "@/components/ui/animated-pressable";
import { Icon } from "@/components/ui/icon";
import { StyledImage } from "@/components/ui/styled-image";
import { Text } from "@/components/ui/text";
import { ZoomLink } from "@/components/ui/zoom-link";
import { useTextHeight } from "@/lib/layout";
import { TEXT_END_CLASS } from "@/lib/rtl";
import { useCurrencyFormatter } from "@/hooks/use-currency";
import { formatSecretSantaDate, getSecretSantaAccent } from "@/lib/secret-santa";
import { cn } from "@/lib/utils";
import { getWishlistAccentClass } from "@/lib/wishlists";
import type { SecretSantaListItem } from "@wishlist/backend/types/secret-santa";
import type { Href } from "expo-router";
import { CalendarDays, Pencil, Trash2, Users } from "lucide-react-native";
import { useGT, useLocale } from "gt-react-native";
import * as React from "react";
import { Image, Pressable, View } from "react-native";

export const SecretSantaEventCard = React.memo(function SecretSantaEventCard({
  event,
  width,
  onDelete,
  onEdit,
  href,
}: {
  event: SecretSantaListItem;
  width: number;
  onDelete?: (event: SecretSantaListItem) => void;
  onEdit?: (event: SecretSantaListItem) => void;
  /** Where the card opens, with a zoom transition out of it. */
  href: Href;
}) {
  const t = useGT();
  const { formatPrice } = useCurrencyFormatter();
  const locale = useLocale();
  const {
    cardRef: menuCardRef,
    triggerRef: menuTriggerRef,
    openMenu,
    onOpenChange: onMenuOpenChange,
    preview: menuPreview,
  } = useDropdownMenuPreview();
  const titleHeight = useTextHeight(40);
  const showMenu = event.is_owner && Boolean(onEdit || onDelete);
  const imageSource = React.useMemo(
    () => (event.image_url ? { uri: event.image_url } : null),
    [event.image_url],
  );

  return (
    <View style={{ width }}>
      <DropdownMenu className="relative" onOpenChange={onMenuOpenChange}>
        <View ref={menuCardRef} collapsable={false}>
          <ZoomLink href={href} accessibilityLabel={t('Open "{name}"', { name: event.name })}>
            <AnimatedPressable
              accessibilityRole="button"
              accessibilityLabel={t('Open "{name}"', { name: event.name })}
              onLongPress={showMenu ? openMenu : undefined}
              className="overflow-hidden rounded-xl border border-border-subtle bg-card-bg"
              pressedScale={0.99}
            >
              <View
                className={cn(
                  "relative h-32 items-center justify-center overflow-hidden",
                  getWishlistAccentClass(getSecretSantaAccent(event.id)),
                )}
              >
                {imageSource ? (
                  <StyledImage
                    source={imageSource}
                    contentFit="cover"
                    cachePolicy="memory-disk"
                    recyclingKey={event.id}
                    transition={0}
                    className="absolute inset-0 size-full"
                  />
                ) : (
                  <Image
                    source={require("@/assets/images/secret-santa-tab.png")}
                    className="size-10 opacity-85"
                    tintColorClassName="accent-white"
                  />
                )}
                {event.is_owner ? (
                  <View className="absolute end-3 top-3 rounded-full border border-white/25 bg-black/50 px-2 py-1">
                    <Text className="text-[11px] font-extrabold text-white">{t("Owner")}</Text>
                  </View>
                ) : null}
              </View>

              <View className="gap-3 p-4">
                <View className="flex-row items-start justify-between gap-3">
                  <View className="min-w-0 flex-1 gap-1">
                    <Text
                      className="text-base font-bold leading-5 text-text"
                      style={{ minHeight: titleHeight }}
                      numberOfLines={2}
                    >
                      {event.name}
                    </Text>
                    <PendingSync id={event.id} />
                    <Text className="text-sm font-semibold text-brand" numberOfLines={1}>
                      {formatPrice(event.budget, event.currency) || " "}
                    </Text>
                  </View>
                  <View className="max-w-[48%] shrink-0 items-end gap-1.5">
                    <View className="flex-row items-center justify-end gap-1.5">
                      <Icon as={CalendarDays} className="size-4 text-text-muted" />
                      <Text
                        className={cn(TEXT_END_CLASS, "text-sm text-text-muted")}
                        numberOfLines={1}
                      >
                        {formatSecretSantaDate(event.event_date, locale ?? "en")}
                      </Text>
                    </View>
                    <View className="flex-row items-center justify-end gap-1.5">
                      <Icon as={Users} className="size-4 text-text-muted" />
                      <Text
                        className={cn(TEXT_END_CLASS, "text-sm text-text-muted")}
                        numberOfLines={1}
                      >
                        {event.participants_count === 1
                          ? t("1 participant")
                          : t("{count} participants", { count: event.participants_count })}
                      </Text>
                    </View>
                  </View>
                </View>
              </View>
            </AnimatedPressable>
          </ZoomLink>
        </View>
        {showMenu ? (
          <DropdownMenuTrigger asChild>
            <Pressable
              ref={menuTriggerRef}
              pointerEvents="none"
              className="absolute inset-0 opacity-0"
            />
          </DropdownMenuTrigger>
        ) : null}
        <DropdownMenuContent backdrop="blur" preview={menuPreview} sideOffset={10}>
          {onEdit ? (
            <DropdownMenuItem layout="action" onPress={() => onEdit(event)}>
              <Text className="flex-1">{t("Edit")}</Text>
              <Icon as={Pencil} className="ms-auto size-4 text-text-muted" />
            </DropdownMenuItem>
          ) : null}
          {onDelete ? (
            <DropdownMenuItem layout="action" variant="destructive" onPress={() => onDelete(event)}>
              <Text className="flex-1">{t("Delete")}</Text>
              <Icon as={Trash2} className="ms-auto size-4 text-destructive" />
            </DropdownMenuItem>
          ) : null}
        </DropdownMenuContent>
      </DropdownMenu>
    </View>
  );
});
