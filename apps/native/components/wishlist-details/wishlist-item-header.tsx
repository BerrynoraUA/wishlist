import { AnimatedPressable } from "@/components/ui/animated-pressable";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { DatePicker } from "@/components/ui/date-picker";
import { Icon } from "@/components/ui/icon";
import { Input } from "@/components/ui/input";
import { GLASS_CAPSULE_STYLE, HAS_LIQUID_GLASS } from "@/components/ui/liquid-glass";
import { ScreenTopBackdrop } from "@/components/ui/screen-top-backdrop";
import { StyledImage } from "@/components/ui/styled-image";
import { Text } from "@/components/ui/text";
import { TouchTarget } from "@/components/ui/touch-target";
import { GuideTarget } from "@/components/user-guide/guide-target";
import { WishlistDetailsSheet } from "@/components/wishlist-details/sheets/wishlist-details-sheet";
import { usePatchWishlist } from "@/hooks/use-wishlists";
import {
  WISHLIST_VISIBILITY_ICONS,
  getWishlistAccentClass,
  getWishlistVisibilityLabels,
  getWishlistVisibilityOptions,
} from "@/lib/wishlists";
import { cn } from "@/lib/utils";
import { GlassView } from "expo-glass-effect";
import type { Wishlist, WishlistVisibility } from "@wishlist/backend/types/wishlist";
import {
  Calendar,
  ChevronDown,
  KeyRound,
  Lock,
  MoreHorizontal,
  Pencil,
  Share2,
  Trash2,
  X,
} from "lucide-react-native";
import { useGT } from "gt-react-native";
import * as React from "react";
import { Controller, useForm } from "react-hook-form";
import { Pressable, View, type LayoutChangeEvent } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useHorizontalSafeArea } from "@/lib/layout";

/** Side of the round share and menu buttons (`size-9`). */
const HEADER_ACTION_SIZE = 36;

type HeaderInlineFormValues = {
  title: string;
  description: string;
};

export function WishlistItemHeader({
  wishlist,
  isOwner,
  onEdit,
  onDelete,
  onShare,
  onManageAccess,
  manageAccessLocked = false,
}: {
  wishlist: Wishlist;
  isOwner: boolean;
  onEdit?: () => void;
  onDelete?: () => void;
  onShare?: () => void;
  onManageAccess?: () => void;
  manageAccessLocked?: boolean;
}) {
  const t = useGT();
  const insets = useSafeAreaInsets();
  const horizontal = useHorizontalSafeArea();
  const visibilityLabels = React.useMemo(() => getWishlistVisibilityLabels(t), [t]);
  const visibilityOptions = React.useMemo(() => getWishlistVisibilityOptions(t), [t]);
  const patchWishlist = usePatchWishlist();
  const { control, getValues, setValue } = useForm<HeaderInlineFormValues>({
    defaultValues: {
      title: wishlist.title,
      description: wishlist.description ?? "",
    },
  });
  const [editingTitle, setEditingTitle] = React.useState(false);
  const [editingDescription, setEditingDescription] = React.useState(false);
  const [detailsOpen, setDetailsOpen] = React.useState(false);
  const [displayTitle, setDisplayTitle] = React.useState(wishlist.title);
  const optimisticTitleRef = React.useRef<string | null>(null);
  const longPressTriggeredRef = React.useRef(false);
  const visibility = wishlist.visibility_type;
  const VisibilityIcon = WISHLIST_VISIBILITY_ICONS[visibility];
  const eventDate = wishlist.event_date;
  const canInlineEdit = isOwner;
  const hasButtonsRow = Boolean(onShare);
  const hasActionsMenu = Boolean((isOwner && onManageAccess) || onEdit || onDelete);
  const headerActionsCount = Number(Boolean(onShare)) + Number(hasActionsMenu);
  const headerActionsRightPadding =
    headerActionsCount >= 3 ? "pe-32" : headerActionsCount === 2 ? "pe-20" : "pe-12";
  // How far a wrapped title reaches below the action buttons. The user guide's share
  // tooltip drops by this much so it sits under the title instead of over its last line.
  const [titleOverflow, setTitleOverflow] = React.useState(0);
  const handleTitleLayout = (event: LayoutChangeEvent) => {
    const next = Math.max(0, Math.round(event.nativeEvent.layout.height) - HEADER_ACTION_SIZE);
    setTitleOverflow((current) => (current === next ? current : next));
  };
  React.useEffect(() => {
    if (!editingTitle && optimisticTitleRef.current === null) {
      setValue("title", wishlist.title);
      setDisplayTitle(wishlist.title);
    }
  }, [editingTitle, setValue, wishlist.title]);

  React.useEffect(() => {
    if (!editingDescription) setValue("description", wishlist.description ?? "");
  }, [editingDescription, setValue, wishlist.description]);

  function saveTitle() {
    const nextTitle = getValues("title").trim();
    if (!nextTitle || nextTitle === wishlist.title || patchWishlist.isPending) {
      setEditingTitle(false);
      return;
    }
    const previousTitle = displayTitle;
    optimisticTitleRef.current = nextTitle;
    setDisplayTitle(nextTitle);
    setEditingTitle(false);
    patchWishlist.mutate(
      { id: wishlist.id, values: { title: nextTitle } },
      {
        onError: () => {
          optimisticTitleRef.current = null;
          setDisplayTitle(previousTitle);
          setValue("title", previousTitle);
        },
        onSuccess: (updatedWishlist) => {
          optimisticTitleRef.current = null;
          setDisplayTitle(updatedWishlist.title);
          setValue("title", updatedWishlist.title);
        },
      },
    );
  }

  function saveDescription() {
    const nextDescription = getValues("description").trim();
    setEditingDescription(false);
    if (nextDescription === (wishlist.description ?? "") || patchWishlist.isPending) return;
    patchWishlist.mutate({ id: wishlist.id, values: { description: nextDescription } });
  }

  function updateVisibility(nextVisibility: WishlistVisibility) {
    if (nextVisibility === wishlist.visibility_type || patchWishlist.isPending) return;
    patchWishlist.mutate({ id: wishlist.id, values: { visibility: nextVisibility } });
  }

  function updateEventDate(date: string | null) {
    if (patchWishlist.isPending) return;
    patchWishlist.mutate({
      id: wishlist.id,
      values: { eventDate: date },
    });
  }

  function prepareHeaderPress() {
    longPressTriggeredRef.current = false;
  }

  function openDetails() {
    if (longPressTriggeredRef.current) return;
    setDetailsOpen(true);
  }

  function startTitleEditing() {
    if (!canInlineEdit) return;
    longPressTriggeredRef.current = true;
    setEditingTitle(true);
  }

  function startDescriptionEditing() {
    if (!canInlineEdit) return;
    longPressTriggeredRef.current = true;
    setEditingDescription(true);
  }

  const titleContent = editingTitle ? (
    <Controller
      control={control}
      name="title"
      render={({ field: { onChange, value } }) => (
        <Input
          autoFocus
          value={value}
          onChangeText={onChange}
          onBlur={saveTitle}
          returnKeyType="done"
          onSubmitEditing={saveTitle}
          multiline
          className="h-20 items-start py-3 text-xl font-extrabold"
          textAlignVertical="top"
        />
      )}
    />
  ) : (
    <AnimatedPressable
      accessibilityRole="button"
      accessibilityLabel={t("Open wishlist details")}
      onPressIn={prepareHeaderPress}
      onPress={openDetails}
      onLongPress={canInlineEdit ? startTitleEditing : undefined}
    >
      <Text className="text-[21px] font-extrabold leading-6 text-white" numberOfLines={2}>
        {displayTitle}
      </Text>
    </AnimatedPressable>
  );

  const descriptionContent = editingDescription ? (
    <Controller
      control={control}
      name="description"
      render={({ field: { onChange, value } }) => (
        <Input
          autoFocus
          value={value}
          onChangeText={onChange}
          onBlur={saveDescription}
          multiline
          className="mt-2 h-20 items-start py-3 text-sm"
          textAlignVertical="top"
        />
      )}
    />
  ) : wishlist.description || canInlineEdit ? (
    <AnimatedPressable
      accessibilityRole="button"
      accessibilityLabel={t("Open wishlist details")}
      onPressIn={prepareHeaderPress}
      onPress={openDetails}
      onLongPress={canInlineEdit ? startDescriptionEditing : undefined}
    >
      <Text className="mt-2 text-sm leading-5 text-white/90" numberOfLines={3}>
        {wishlist.description || t("Add a short description")}
      </Text>
    </AnimatedPressable>
  ) : null;

  const actionsMenu = hasActionsMenu ? (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <HeaderActionButton accessibilityLabel={t("Wishlist actions")}>
          <Icon as={MoreHorizontal} className="size-4 text-white" />
        </HeaderActionButton>
      </DropdownMenuTrigger>
      <DropdownMenuContent className="min-w-48">
        {isOwner && onManageAccess ? (
          <DropdownMenuItem textValue={t("Manage access")} onPress={onManageAccess}>
            <Icon
              as={manageAccessLocked ? Lock : KeyRound}
              className="size-4 text-popover-foreground"
            />
            <Text>{t("Manage access")}</Text>
            {manageAccessLocked ? (
              <Text className="ms-auto text-xs font-bold text-brand">{t("Premium")}</Text>
            ) : null}
          </DropdownMenuItem>
        ) : null}
        {onEdit ? (
          <DropdownMenuItem textValue={t("Edit")} onPress={onEdit}>
            <Icon as={Pencil} className="size-4 text-popover-foreground" />
            <Text>{t("Edit")}</Text>
          </DropdownMenuItem>
        ) : null}
        {onDelete ? (
          <DropdownMenuItem
            textValue={t("Delete")}
            onPress={onDelete}
            className="active:bg-danger-bg dark:active:bg-danger-bg/90"
          >
            <Icon as={Trash2} className="size-4 text-destructive" />
            <Text className="text-destructive">{t("Delete")}</Text>
          </DropdownMenuItem>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  ) : null;

  return (
    <>
      <View className="w-full self-stretch border-b border-border-subtle">
        <ScreenTopBackdrop>
          <View className={cn("absolute inset-0", getWishlistAccentClass(wishlist.accent_type))} />
          <View className="absolute inset-0 bg-black/20" />
          <View className="absolute inset-x-0 top-0 h-20 bg-linear-to-b from-black/35 to-black/0" />
        </ScreenTopBackdrop>
        <View
          className="overflow-visible px-4 pb-4"
          style={{
            paddingTop: insets.top + 8,
            marginLeft: horizontal.left,
            marginRight: horizontal.right,
          }}
        >
          {hasButtonsRow || hasActionsMenu ? (
            <View
              className="absolute end-4 z-10 flex-row items-center justify-end gap-2"
              style={{ top: insets.top + 8 }}
            >
              {onShare ? (
                <GuideTarget
                  id="wishlist-share"
                  borderRadius={999}
                  tooltipVerticalOffset={titleOverflow}
                >
                  <HeaderActionButton accessibilityLabel={t("Share wishlist")} onPress={onShare}>
                    <Icon as={Share2} className="size-4 text-white" />
                  </HeaderActionButton>
                </GuideTarget>
              ) : null}

              {actionsMenu}
            </View>
          ) : null}

          <View className="gap-4">
            {wishlist.image_url ? (
              <View className="flex-row items-start gap-3">
                <View className="size-24 shrink-0 overflow-hidden rounded-2xl border border-white/35 bg-white/15">
                  <StyledImage
                    source={{ uri: wishlist.image_url }}
                    contentFit="cover"
                    cachePolicy="memory-disk"
                    recyclingKey={wishlist.id}
                    className="size-full"
                  />
                </View>
                <View className="min-w-0 flex-1" style={{ minHeight: 104 }}>
                  <View
                    className={cn(
                      headerActionsCount > 0 && "min-h-9 justify-center",
                      headerActionsCount > 0 && headerActionsRightPadding,
                    )}
                    style={{ minHeight: headerActionsCount > 0 ? HEADER_ACTION_SIZE : undefined }}
                    onLayout={handleTitleLayout}
                  >
                    {titleContent}
                  </View>
                  {descriptionContent}
                </View>
              </View>
            ) : (
              <View className="min-w-0">
                <View
                  className={cn(
                    headerActionsCount > 0 && "min-h-9 justify-center",
                    headerActionsCount > 0 && headerActionsRightPadding,
                  )}
                  style={{ minHeight: headerActionsCount > 0 ? HEADER_ACTION_SIZE : undefined }}
                  onLayout={handleTitleLayout}
                >
                  {titleContent}
                </View>
                {descriptionContent}
              </View>
            )}

            <DatePicker value={eventDate} onChange={updateEventDate}>
              {({ displayValue, openPicker }) => (
                <View className="w-full flex-row items-center gap-2">
                  {canInlineEdit ? (
                    <View className="flex-1">
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <AnimatedPressable
                            hitSlop={4}
                            className="h-9 w-full flex-row items-center justify-center gap-1.5 rounded-full border border-white/35 bg-white/25 px-3"
                          >
                            <Icon as={VisibilityIcon} className="size-3.5 text-white" />
                            <Text className="text-xs font-bold text-white" numberOfLines={1}>
                              {visibilityLabels[visibility]}
                            </Text>
                            <Icon as={ChevronDown} className="size-3 text-white/80" />
                          </AnimatedPressable>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent className="min-w-48">
                          {visibilityOptions.map((option) => (
                            <DropdownMenuItem
                              key={option.value}
                              textValue={option.label}
                              onPress={() => updateVisibility(option.visibility)}
                            >
                              <Icon as={option.icon} className="size-4 text-popover-foreground" />
                              <Text>{option.label}</Text>
                            </DropdownMenuItem>
                          ))}
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </View>
                  ) : (
                    <View className="h-9 flex-1 flex-row items-center justify-center gap-1.5 rounded-full border border-white/35 bg-white/25 px-3">
                      <Icon as={VisibilityIcon} className="size-3.5 text-white" />
                      <Text className="text-xs font-bold text-white" numberOfLines={1}>
                        {visibilityLabels[visibility]}
                      </Text>
                    </View>
                  )}

                  {eventDate || canInlineEdit ? (
                    eventDate && canInlineEdit ? (
                      <View className="h-9 flex-1 flex-row items-center rounded-full border border-white/35 bg-white/25 ps-3 pe-1">
                        <TouchTarget
                          accessibilityRole="button"
                          accessibilityLabel={t("Wishlist event date")}
                          onPress={openPicker}
                          slop={{ x: 0, y: 4 }}
                          className="flex-1"
                          contentClassName="h-9 flex-row items-center justify-center gap-1.5 pe-2"
                        >
                          <Icon as={Calendar} className="size-3.5 text-white" />
                          <Text className="text-xs font-bold text-white" numberOfLines={1}>
                            {displayValue}
                          </Text>
                        </TouchTarget>
                        <TouchTarget
                          accessibilityRole="button"
                          accessibilityLabel={t("Clear date")}
                          onPress={() => updateEventDate(null)}
                          slop={6}
                          contentClassName="size-8 items-center justify-center rounded-full"
                        >
                          <Icon as={X} className="size-3.5 text-white/75" />
                        </TouchTarget>
                      </View>
                    ) : (
                      <AnimatedPressable
                        accessibilityRole={canInlineEdit ? "button" : "text"}
                        accessibilityLabel={eventDate ? t("Wishlist event date") : t("Add date")}
                        onPress={canInlineEdit ? openPicker : undefined}
                        hitSlop={4}
                        className="h-9 flex-1 flex-row items-center justify-center gap-1.5 rounded-full border border-white/35 bg-white/25 px-3"
                      >
                        <Icon as={Calendar} className="size-3.5 text-white" />
                        <Text className="text-xs font-bold text-white" numberOfLines={1}>
                          {eventDate ? displayValue : t("Add date")}
                        </Text>
                      </AnimatedPressable>
                    )
                  ) : null}
                </View>
              )}
            </DatePicker>
          </View>
        </View>
      </View>
      {detailsOpen ? (
        <WishlistDetailsSheet wishlist={wishlist} onClose={() => setDetailsOpen(false)} />
      ) : null}
    </>
  );
}

/**
 * A round button over the cover. iOS 26 draws it as clear, interactive liquid glass (the
 * system look for controls over imagery), kept dark so the white glyph reads on any accent.
 */
function HeaderActionButton({
  ref,
  children,
  ...props
}: React.ComponentProps<typeof Pressable> & React.RefAttributes<View>) {
  if (!HAS_LIQUID_GLASS) {
    return (
      <AnimatedPressable
        ref={ref}
        accessibilityRole="button"
        hitSlop={6}
        className="size-9 items-center justify-center rounded-full border border-white/35 bg-white/25"
        {...props}
      >
        {children}
      </AnimatedPressable>
    );
  }

  return (
    <GlassView
      isInteractive
      glassEffectStyle="clear"
      colorScheme="dark"
      style={GLASS_CAPSULE_STYLE}
    >
      <Pressable
        ref={ref}
        accessibilityRole="button"
        hitSlop={6}
        className="size-9 items-center justify-center"
        {...props}
      >
        {children}
      </Pressable>
    </GlassView>
  );
}
