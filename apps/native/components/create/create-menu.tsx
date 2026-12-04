import { onlineManager } from "@tanstack/react-query";
import { AddFriendSheet, getFriendInviteLink } from "@/components/friends/sheets/add-friend-sheet";
import { FriendGroupSheet } from "@/components/friends/sheets/friend-group-sheet";
import { SecretSantaCreateEditSheet } from "@/components/secret-santa/sheets/secret-santa-create-edit-sheet";
import { AnimatedPressable } from "@/components/ui/animated-pressable";
import { Icon } from "@/components/ui/icon";
import { Text } from "@/components/ui/text";
import { useUserGuide } from "@/components/user-guide/user-guide-provider";
import { GuideTarget } from "@/components/user-guide/guide-target";
import { WishlistItemCreateEditSheet } from "@/components/wishlist-details/sheets/wishlist-item-create-edit-sheet";
import { WishlistCreateEditSheet } from "@/components/wishlists/sheets/wishlist-create-edit-sheet";
import { USER_GUIDE_STEP_IDS } from "@/components/user-guide/user-guide-config";
import { useCreateFriendGroup } from "@/hooks/use-friends";
import { useCurrentUserId } from "@/hooks/use-user";
import { hapticSuccess } from "@/lib/haptics";
import { showToast } from "@/components/ui/toast";
import { useProGate } from "@/hooks/use-pro-gate";
import { useInfiniteSecretSantaEvents } from "@/hooks/use-secret-santa";
import { useMyStatistics, useWishlistById } from "@/hooks/use-wishlists";
import { getFabGradientClassName } from "@/components/navigation/android-tab-bar";
import {
  NAV_TAB_BAR_FAB_OVERHANG,
  NAV_TAB_BAR_HEIGHT,
  useBottomSafeAreaPadding,
  useHorizontalSafeArea,
} from "@/lib/layout";
import { cn } from "@/lib/utils";
import { hasIosTabRail, useCreateButtonCenter } from "@/lib/create-button-box";
import { isWishlistDetailPath } from "@/lib/routes";
import { extractSharedProductUrl } from "@/lib/share-intent";
import {
  readShowcaseOverlay,
  SHOWCASE_ENABLED,
  subscribeToShowcaseOverlay,
} from "@/lib/showcase/showcase-control";
import { SHOWCASE_ITEM_LINK_URL } from "@wishlist/backend/supabase/showcase/constants";
import { Portal } from "@rn-primitives/portal";
import * as Clipboard from "expo-clipboard";
import { useShareIntentContext } from "expo-share-intent";
import { useGlobalSearchParams, usePathname } from "expo-router";
import {
  Copy,
  Gift,
  Link,
  PartyPopper,
  PencilLine,
  Search,
  Star,
  UserPlus,
  Users,
  X,
  type LucideIcon,
} from "lucide-react-native";
import { useGT } from "gt-react-native";
import { useUniwind } from "uniwind";
import * as React from "react";
import {
  BackHandler,
  I18nManager,
  Platform,
  Pressable,
  View,
  useWindowDimensions,
} from "react-native";
import Animated, {
  FadeIn,
  FadeInDown,
  FadeOut,
  FadeOutDown,
  withDelay,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { FREE_LIMITS } from "@wishlist/backend/types/subscription";

export type CreateAction =
  | "item-scratch"
  | "item-link"
  | "wishlist"
  | "secret-santa"
  | "friend"
  | "friend-group";
export type ItemCreateSource = "scratch" | "link";
type CreateMenuAction = CreateAction | "item" | "friend-link";

const MENU_ROW_HEIGHT = 60;
const MENU_ROW_GAP = 10;
const MENU_ROW_WIDTH = 240;
const MENU_RAIL_GAP = 12;

/** Row height (40 icon + 2×10 padding) plus the 10px stack gap. */
const MENU_ROW_STRIDE = MENU_ROW_HEIGHT + MENU_ROW_GAP;
const MAIN_MENU_GUIDE_TARGETS: Record<number, string> = {
  [USER_GUIDE_STEP_IDS.startWishlist]: "create-menu-wishlist",
  [USER_GUIDE_STEP_IDS.createWishlist]: "create-menu-wishlist",
  [USER_GUIDE_STEP_IDS.addItem]: "create-menu-item",
  [USER_GUIDE_STEP_IDS.createItem]: "create-menu-item",
  [USER_GUIDE_STEP_IDS.inviteFriend]: "create-menu-friend",
  [USER_GUIDE_STEP_IDS.createGroup]: "create-menu-friend-group",
};
/** Approximate center of the trailing "+" action button, from the right edge. */
const IOS_PLUS_BUTTON_RIGHT_OFFSET = 40;

/**
 * Springs each row from the estimated native Create button center.
 */
function iosEnteringFromPlusButton(
  fromX: number,
  bottomRowOffsetY: number,
  indexFromBottom: number,
) {
  const springConfig = { damping: 18, stiffness: 220, mass: 0.7 };
  const delay = indexFromBottom * 45;
  const fromY = bottomRowOffsetY + indexFromBottom * MENU_ROW_STRIDE;

  return () => {
    "worklet";
    return {
      initialValues: {
        opacity: 0,
        transform: [{ translateX: fromX }, { translateY: fromY }, { scale: 0.3 }],
      },
      animations: {
        opacity: withDelay(delay, withTiming(1, { duration: 160 })),
        transform: [
          { translateX: withDelay(delay, withSpring(0, springConfig)) },
          { translateY: withDelay(delay, withSpring(0, springConfig)) },
          { scale: withDelay(delay, withSpring(1, springConfig)) },
        ],
      },
    };
  };
}

type CreateMenuEntry = {
  action: CreateMenuAction;
  icon: LucideIcon;
  label: string;
  /** Completes the matching user-guide step when the action is chosen. */
  guideStep?: number;
  guideTargetId?: string;
};

/**
 * Wishlist detail route id while the user is viewing one, so items created
 * from the global "+" menu default to that wishlist.
 */
function useContextualWishlistId() {
  const pathname = usePathname();
  const params = useGlobalSearchParams<{ id?: string | string[] }>();

  if (!isWishlistDetailPath(pathname)) return undefined;

  const routeId = Array.isArray(params.id) ? params.id[0] : params.id;
  return routeId || undefined;
}

/**
 * Current data for a query, waiting for the first fetch if it has not landed yet.
 * Resolves to `undefined` rather than throwing when the fetch fails.
 */
async function settledData<TData>(query: {
  data: TData | undefined;
  refetch: () => Promise<{ data: TData | undefined }>;
}): Promise<TData | undefined> {
  if (query.data !== undefined || !onlineManager.isOnline()) return query.data;

  return query
    .refetch()
    .then((result) => result.data)
    .catch(() => undefined);
}

function readNoOverlay() {
  return null;
}

function useShowcaseOverlay() {
  return React.useSyncExternalStore(
    SHOWCASE_ENABLED ? subscribeToShowcaseOverlay : subscribeToNothing,
    SHOWCASE_ENABLED ? readShowcaseOverlay : readNoOverlay,
  );
}

function subscribeToNothing() {
  return () => {};
}

export function CreateMenuHost({
  open,
  onOpenChange,
  children,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  children: React.ReactNode;
}) {
  const t = useGT();
  const { completeStep, currentStep, setGuideSurface } = useUserGuide();
  const [action, setAction] = React.useState<CreateAction | null>(null);
  const [itemMenuOpen, setItemMenuOpen] = React.useState(false);
  const [friendMenuOpen, setFriendMenuOpen] = React.useState(false);
  const guideStepId = currentStep?.id;
  const highlightedMenuTargetId =
    open && guideStepId
      ? (MAIN_MENU_GUIDE_TARGETS[guideStepId] ?? null)
      : itemMenuOpen &&
          (guideStepId === USER_GUIDE_STEP_IDS.addItem ||
            guideStepId === USER_GUIDE_STEP_IDS.createItem)
        ? "create-item-source-scratch"
        : friendMenuOpen && guideStepId === USER_GUIDE_STEP_IDS.inviteFriend
          ? "create-friend-search"
          : null;

  React.useLayoutEffect(() => {
    let targetId: string | null = null;
    let mode: "menu" | "sheet" | "hidden" | null = null;

    if (highlightedMenuTargetId) {
      targetId = highlightedMenuTargetId;
      mode = "menu";
    } else if (action === "wishlist" && guideStepId === USER_GUIDE_STEP_IDS.createWishlist) {
      targetId = "create-wishlist-submit";
      mode = "sheet";
    } else if (
      (action === "item-scratch" || action === "item-link") &&
      guideStepId === USER_GUIDE_STEP_IDS.createItem
    ) {
      targetId = "create-item-submit";
      mode = "sheet";
    } else if (action === "friend-group" && guideStepId === USER_GUIDE_STEP_IDS.createGroup) {
      targetId = "create-group-submit";
      mode = "sheet";
    } else if (action === "friend" && guideStepId === USER_GUIDE_STEP_IDS.inviteFriend) {
      mode = "hidden";
    } else if (
      (action === "wishlist" && guideStepId === USER_GUIDE_STEP_IDS.startWishlist) ||
      ((action === "item-scratch" || action === "item-link") &&
        guideStepId === USER_GUIDE_STEP_IDS.addItem)
    ) {
      mode = "hidden";
    }

    const surface = mode && guideStepId ? { stepId: guideStepId, targetId, mode } : null;
    setGuideSurface(surface);
  }, [action, guideStepId, highlightedMenuTargetId, setGuideSurface]);

  React.useEffect(() => () => setGuideSurface(null), [setGuideSurface]);
  const { data: userId } = useCurrentUserId();
  const [sharedUrl, setSharedUrl] = React.useState<string | null>(null);
  const contextualWishlistId = useContextualWishlistId();
  const { isGated, openPaywall } = useProGate();
  const { hasShareIntent, shareIntent, resetShareIntent } = useShareIntentContext();

  // This host only mounts behind the auth gate, so a link shared while signed out sits in the
  // provider and lands here the moment the tabs come up after sign-in. Text with no link still
  // opens the sheet — on an empty form, rather than the app appearing to do nothing.
  React.useEffect(() => {
    if (!hasShareIntent) return;

    setSharedUrl(extractSharedProductUrl(shareIntent));
    setAction("item-link");
    resetShareIntent();
  }, [hasShareIntent, resetShareIntent, shareIntent]);

  // Lets the app-store capture photograph this sheet, which no route can reach.
  // Constant `null` outside showcase builds, so the effect never runs.
  const showcaseOverlay = useShowcaseOverlay();

  React.useEffect(() => {
    if (showcaseOverlay === "item-link") {
      setSharedUrl(SHOWCASE_ITEM_LINK_URL);
      setAction("item-link");
      return;
    }
    setSharedUrl(null);
    setAction((current) => (current === "item-link" ? null : current));
  }, [showcaseOverlay]);

  // This host is mounted for the entire session — expo-router evaluates every `_layout`
  // eagerly to read `unstable_settings`, so it is on the cold-start path — but the three
  // queries below only exist to evaluate free-tier limits when a row is tapped. Latch on
  // first open rather than tracking `open` directly, so they stay warm afterwards instead
  // of being torn down and refetched every time the menu closes.
  const [limitsEnabled, setLimitsEnabled] = React.useState(false);
  const menuVisible = open || itemMenuOpen || friendMenuOpen;

  React.useEffect(() => {
    if (menuVisible) setLimitsEnabled(true);
  }, [menuVisible]);

  const statisticsQuery = useMyStatistics({ enabled: limitsEnabled });
  const contextualWishlistQuery = useWishlistById(contextualWishlistId ?? "", {
    enabled: limitsEnabled,
  });
  const secretSantaQuery = useInfiniteSecretSantaEvents({}, 1, { enabled: limitsEnabled });

  async function handleSelect(entry: CreateMenuEntry) {
    onOpenChange(false);

    if (isGated && (await isLimitReached(entry))) {
      openPaywall();
      return;
    }

    if (entry.guideStep !== undefined && entry.action !== "item" && entry.action !== "friend") {
      completeStep(entry.guideStep);
    }
    if (entry.action === "item") {
      setItemMenuOpen(true);
      return;
    }
    if (entry.action === "friend") {
      setFriendMenuOpen(true);
      return;
    }
    if (entry.action === "friend-link") return;
    setAction(entry.action);
  }

  /**
   * The limit queries start when the menu opens, so a fast tap can arrive before they
   * resolve. Await the in-flight fetch instead of reading `undefined` as zero, which let a
   * free account past the limit. A fetch that genuinely fails still falls through to zero —
   * blocking creation while offline would be a worse trade than the occasional bypass.
   */
  async function isLimitReached(entry: CreateMenuEntry) {
    switch (entry.action) {
      case "wishlist": {
        const data = await settledData(statisticsQuery);
        return (data?.wishlists_count ?? 0) >= FREE_LIMITS.maxWishlists;
      }
      case "item": {
        if (!contextualWishlistId) return false;
        const data = await settledData(contextualWishlistQuery);
        return (data?.items_count ?? 0) >= FREE_LIMITS.maxItemsPerWishlist;
      }
      case "secret-santa": {
        const data = await settledData(secretSantaQuery);
        return (data?.pages[0]?.total ?? 0) >= FREE_LIMITS.maxSecretSantaEvents;
      }
      default:
        return false;
    }
  }

  function handleItemSelect(source: ItemCreateSource) {
    setItemMenuOpen(false);
    setAction(source === "link" ? "item-link" : "item-scratch");
    completeStep(USER_GUIDE_STEP_IDS.addItem);
  }

  async function handleFriendSelect(entry: CreateMenuEntry) {
    setFriendMenuOpen(false);

    if (entry.action === "friend") {
      setAction("friend");
      return;
    }

    if (!userId) return;
    await Clipboard.setStringAsync(getFriendInviteLink(userId));
    hapticSuccess();
    showToast(t("Invite link copied"));
    completeStep(USER_GUIDE_STEP_IDS.inviteFriend);
  }

  function closeAction(openState: boolean) {
    if (!openState) {
      setAction(null);
      setSharedUrl(null);
    }
  }

  return (
    <>
      {children}
      <CreateActionMenu
        open={open}
        onClose={() => onOpenChange(false)}
        onSelect={handleSelect}
        highlightTargetId={highlightedMenuTargetId}
      />
      <CreateItemSourceMenu
        open={itemMenuOpen}
        onClose={() => setItemMenuOpen(false)}
        onSelect={handleItemSelect}
        highlightTargetId={highlightedMenuTargetId}
      />
      <CreateFriendInviteMenu
        open={friendMenuOpen}
        onClose={() => setFriendMenuOpen(false)}
        onSelect={(entry) => void handleFriendSelect(entry)}
        highlightTargetId={highlightedMenuTargetId}
      />
      <WishlistCreateEditSheet
        mode="create"
        open={action === "wishlist"}
        onOpenChange={closeAction}
      />
      <WishlistItemCreateEditSheet
        mode="create"
        createSource={action === "item-link" ? "link" : "scratch"}
        wishlistId={contextualWishlistId}
        initialUrl={sharedUrl ?? undefined}
        open={action === "item-scratch" || action === "item-link"}
        onOpenChange={closeAction}
      />
      <SecretSantaCreateEditSheet
        mode="create"
        open={action === "secret-santa"}
        onOpenChange={closeAction}
      />
      {action === "friend" ? (
        <AddFriendSheet
          onClose={() => {
            completeStep(USER_GUIDE_STEP_IDS.inviteFriend);
            closeAction(false);
          }}
        />
      ) : null}
      {action === "friend-group" ? <CreateFriendGroupSheet onOpenChange={closeAction} /> : null}
    </>
  );
}

export function CreateItemSourceMenu({
  open,
  onClose,
  onSelect,
  highlightTargetId,
}: {
  open: boolean;
  onClose: () => void;
  onSelect: (source: ItemCreateSource) => void;
  highlightTargetId?: string | null;
}) {
  const t = useGT();
  const entries: CreateMenuEntry[] = [
    {
      action: "item-scratch",
      icon: PencilLine,
      label: t("Create from scratch"),
      guideTargetId: "create-item-source-scratch",
    },
    { action: "item-link", icon: Link, label: t("Create from link") },
  ];

  return (
    <CreateFloatingMenu
      open={open}
      onClose={onClose}
      entries={entries}
      onSelect={(entry) => onSelect(entry.action === "item-link" ? "link" : "scratch")}
      highlightTargetId={highlightTargetId}
    />
  );
}

/** "Invite Friend" branches like "New Wish": copy the invite link, or search by handle. */
function CreateFriendInviteMenu({
  open,
  onClose,
  onSelect,
  highlightTargetId,
}: {
  open: boolean;
  onClose: () => void;
  onSelect: (entry: CreateMenuEntry) => void;
  highlightTargetId?: string | null;
}) {
  const t = useGT();
  const entries: CreateMenuEntry[] = [
    { action: "friend-link", icon: Copy, label: t("Copy link") },
    {
      action: "friend",
      icon: Search,
      label: t("Search by handle"),
      guideTargetId: "create-friend-search",
    },
  ];

  return (
    <CreateFloatingMenu
      open={open}
      onClose={onClose}
      entries={entries}
      onSelect={onSelect}
      highlightTargetId={highlightTargetId}
    />
  );
}

function CreateActionMenu({
  open,
  onClose,
  onSelect,
  highlightTargetId,
}: {
  open: boolean;
  onClose: () => void;
  onSelect: (entry: CreateMenuEntry) => void;
  highlightTargetId?: string | null;
}) {
  const t = useGT();

  if (!open) return null;

  // Rendered top-to-bottom; the last entry sits closest to the + button and
  // animates in first, so the menu appears to unfold upwards.
  const entries: CreateMenuEntry[] = [
    {
      action: "friend-group",
      icon: Users,
      label: t("Friend Group"),
      guideTargetId: "create-menu-friend-group",
    },
    {
      action: "friend",
      icon: UserPlus,
      label: t("Invite Friend"),
      guideStep: USER_GUIDE_STEP_IDS.inviteFriend,
      guideTargetId: "create-menu-friend",
    },
    { action: "secret-santa", icon: PartyPopper, label: t("Secret Santa Event") },
    {
      action: "wishlist",
      icon: Gift,
      label: t("New Wishlist"),
      guideStep: USER_GUIDE_STEP_IDS.startWishlist,
      guideTargetId: "create-menu-wishlist",
    },
    {
      action: "item",
      icon: Star,
      label: t("New Wish"),
      guideStep: USER_GUIDE_STEP_IDS.addItem,
      guideTargetId: "create-menu-item",
    },
  ];

  return (
    <CreateFloatingMenu
      open={open}
      onClose={onClose}
      entries={entries}
      onSelect={onSelect}
      highlightTargetId={highlightTargetId}
    />
  );
}

function CreateFloatingMenu({
  open,
  onClose,
  entries,
  onSelect,
  highlightTargetId,
}: {
  open: boolean;
  onClose: () => void;
  entries: CreateMenuEntry[];
  onSelect: (entry: CreateMenuEntry) => void;
  highlightTargetId?: string | null;
}) {
  if (!open) return null;

  return (
    <Portal name="create-action-menu">
      <CreateFloatingMenuContent
        onClose={onClose}
        entries={entries}
        onSelect={onSelect}
        highlightTargetId={highlightTargetId}
      />
    </Portal>
  );
}

function CreateFloatingMenuContent({
  onClose,
  entries,
  onSelect,
  highlightTargetId,
}: {
  onClose: () => void;
  entries: CreateMenuEntry[];
  onSelect: (entry: CreateMenuEntry) => void;
  highlightTargetId?: string | null;
}) {
  const t = useGT();
  // Mounted under the root PortalHost, so these are the window insets. Reading
  // them in the component that opens the menu would include the native tab bar
  // on iOS when triggered from inside a tab screen, pushing the menu up.
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const horizontal = useHorizontalSafeArea();
  const plusButton = useCreateButtonCenter();
  // The Duo reserves a wider physical right inset for the vertical tab rail.
  const railMenuInset = insets.right + MENU_RAIL_GAP;
  const besideRail = hasIosTabRail(insets) && width - railMenuInset - insets.left >= MENU_ROW_WIDTH;
  // Beside the rail, the bottom row lines up with the "+" it grows out of.
  const menuBottom = besideRail
    ? height - plusButton.y - MENU_ROW_HEIGHT / 2
    : Math.max(insets.bottom, 8) + NAV_TAB_BAR_HEIGHT + 24;
  const menuSides = besideRail
    ? I18nManager.isRTL
      ? { left: railMenuInset }
      : { right: railMenuInset }
    : horizontal;
  const rowsCenterX = besideRail
    ? width - railMenuInset - MENU_ROW_WIDTH / 2
    : insets.left + (width - insets.left - insets.right) / 2;
  const plusCenterX = besideRail ? plusButton.x : width - IOS_PLUS_BUTTON_RIGHT_OFFSET;
  const { theme } = useUniwind();
  const bottomSafeAreaPadding = useBottomSafeAreaPadding();
  const fabSize = 52;
  const closeFabBottom =
    bottomSafeAreaPadding + (NAV_TAB_BAR_HEIGHT - fabSize) / 2 + NAV_TAB_BAR_FAB_OVERHANG;

  // The menu is portaled, not a screen, so Android back would otherwise leave the app.
  React.useEffect(() => {
    const subscription = BackHandler.addEventListener("hardwareBackPress", () => {
      onClose();
      return true;
    });
    return () => subscription.remove();
  }, [onClose]);

  return (
    <View className="absolute inset-0" style={{ zIndex: 10000 }}>
      <Animated.View
        className="absolute inset-0 bg-black/70"
        entering={FadeIn.duration(180)}
        exiting={FadeOut.duration(150)}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t("Close create menu")}
          className="flex-1"
          onPress={onClose}
        />
      </Animated.View>
      {Platform.OS === "android" ? (
        <Animated.View
          className="absolute start-0 end-0 items-center"
          pointerEvents="box-none"
          style={{ bottom: closeFabBottom }}
          entering={FadeIn.duration(120)}
          exiting={FadeOut.duration(120)}
        >
          <AnimatedPressable
            accessibilityRole="button"
            accessibilityLabel={t("Close create menu")}
            onPress={onClose}
            className={cn(
              "items-center justify-center overflow-hidden rounded-full",
              getFabGradientClassName(theme),
            )}
            style={{ width: fabSize, height: fabSize }}
          >
            <Icon as={X} className="size-7 text-white" strokeWidth={2.5} />
          </AnimatedPressable>
        </Animated.View>
      ) : null}
      <View
        className="absolute items-center gap-2.5"
        pointerEvents="box-none"
        style={{ bottom: menuBottom, ...menuSides }}
      >
        {entries.map((entry, index) => (
          <Animated.View
            key={entry.action}
            entering={
              Platform.OS === "ios"
                ? iosEnteringFromPlusButton(
                    plusCenterX - rowsCenterX,
                    besideRail ? 0 : MENU_ROW_STRIDE,
                    entries.length - 1 - index,
                  )
                : FadeInDown.springify()
                    .damping(16)
                    .stiffness(240)
                    .mass(0.7)
                    .delay((entries.length - 1 - index) * 45)
                    .withInitialValues({ opacity: 0, transform: [{ translateY: 48 }] })
            }
            exiting={FadeOutDown.duration(140).delay(index * 20)}
          >
            {entry.guideTargetId ? (
              <GuideTarget
                attachedTooltip={false}
                borderRadius={999}
                id={entry.guideTargetId}
                forceActive={entry.guideTargetId === highlightTargetId}
              >
                <CreateMenuButton entry={entry} onPress={() => onSelect(entry)} />
              </GuideTarget>
            ) : (
              <CreateMenuButton entry={entry} onPress={() => onSelect(entry)} />
            )}
          </Animated.View>
        ))}
      </View>
    </View>
  );
}

function CreateMenuButton({ entry, onPress }: { entry: CreateMenuEntry; onPress: () => void }) {
  return (
    <AnimatedPressable
      accessibilityRole="button"
      accessibilityLabel={entry.label}
      onPress={onPress}
      className="flex-row items-center gap-3 rounded-full border border-border-subtle bg-card-bg dark:bg-bg-muted py-2.5 ps-2.5 pe-5 shadow-[0px_10px_22px_rgba(15,23,42,0.22)]"
      style={{ width: MENU_ROW_WIDTH }}
    >
      <View className="size-10 items-center justify-center rounded-full bg-brand-lighter">
        <Icon as={entry.icon} className="size-5 text-brand" />
      </View>
      <Text className="min-w-0 flex-1 text-base font-bold text-text" numberOfLines={1}>
        {entry.label}
      </Text>
    </AnimatedPressable>
  );
}

function CreateFriendGroupSheet({ onOpenChange }: { onOpenChange: (open: boolean) => void }) {
  const { completeStep } = useUserGuide();
  const createGroup = useCreateFriendGroup();

  return (
    <FriendGroupSheet
      open
      group={null}
      isSaving={createGroup.isPending}
      onOpenChange={onOpenChange}
      onSubmit={(payload) =>
        createGroup.mutateAsync(payload).then(() => {
          completeStep(USER_GUIDE_STEP_IDS.createGroup);
        })
      }
    />
  );
}
