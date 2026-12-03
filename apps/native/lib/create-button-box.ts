import { isLiquidGlassAvailable } from "expo-glass-effect";
import { I18nManager, useWindowDimensions, type LayoutRectangle } from "react-native";
import { useSafeAreaInsets, type EdgeInsets } from "react-native-safe-area-context";
import { NAV_TAB_BAR_FAB_OVERHANG, NAV_TAB_BAR_HEIGHT } from "@/lib/layout";

/** Tabs of the native iOS bar in order. The classic bar gives each an equal slot, like the Android bar. */
const IOS_TABS = ["wishlists", "secret-santa", "create", "friends", "profile"] as const;
const CREATE_SLOT_INDEX = IOS_TABS.indexOf("create");
/** Radius of the raised "+" FAB inside a slot (`FAB_SIZE / 2` in android-tab-bar.tsx). */
const SLOT_BUTTON_RADIUS = 26;

/**
 * `isLiquidGlassAvailable()` is the same condition that produces the floating bar: older iOS
 * (and a compatibility-mode build) keeps the classic 5-slot bar. With Liquid Glass, UIKit lifts
 * the search-role Create tab out of the tab row and draws it as its own circular button trailing
 * the floating bar (see ios-tab-bar.tsx).
 */
const HAS_DETACHED_CREATE_BUTTON = isLiquidGlassAvailable();
/** The detached button is a circle as tall as the bar capsule next to it. */
const FLOATING_BUTTON_RADIUS = NAV_TAB_BAR_HEIGHT / 2;
/** The floating bar keeps the same gap to the window on every edge, inside the safe area. */
const FLOATING_BAR_MARGIN = 24;
/** Space between the floating tab capsule and the detached Create button. */
const FLOATING_BAR_GAP = 8;
/** Keeps a highlight inside the capsule instead of on its rim. */
const FLOATING_TAB_INSET = 4;

/**
 * The iPhone Duo draws the tab bar as a vertical rail inside its wide right inset, in both
 * fold poses and in RTL, tabs top to bottom with Create below them. UIKit doesn't expose its
 * frames, so this is measured on the iOS 27.2 simulator. The rail is pinned to the bottom,
 * but it sits in one of two places that report the same window and insets: Create's center
 * is 59pt above the bottom after a launch and 48pt after a fold, and 48–64pt from the right
 * edge. Aiming between them keeps a highlight within about 10pt of the real button.
 */
const RAIL_MIN_INSET = 80;
const RAIL_CENTER_FROM_RIGHT = 56;
const RAIL_CREATE_CENTER_FROM_BOTTOM = 54;
/** Create's center sits this far below the last tab's. */
const RAIL_CREATE_GAP = 67;
const RAIL_TAB_STRIDE = 50;
const RAIL_BUTTON_RADIUS = 24;

export type CreateButtonBox = { x: number; y: number; radius: number };

type Screen = {
  width: number;
  height: number;
  insets: Pick<EdgeInsets, "bottom" | "left" | "right">;
};

/** Whether the native iOS tab bar is the iPhone Duo's vertical rail on the right. */
export function hasIosTabRail(insets: Screen["insets"]): boolean {
  return (
    process.env.EXPO_OS === "ios" && insets.right >= RAIL_MIN_INSET && insets.right > insets.left
  );
}

function railCenterX({ width }: Screen): number {
  return width - RAIL_CENTER_FROM_RIGHT;
}

function railCreateCenterY({ height }: Screen): number {
  return height - RAIL_CREATE_CENTER_FROM_BOTTOM;
}

function getCreateButtonCenter({ width, height, insets }: Screen): CreateButtonBox {
  if (hasIosTabRail(insets)) {
    return {
      x: railCenterX({ width, height, insets }),
      y: railCreateCenterY({ width, height, insets }),
      radius: RAIL_BUTTON_RADIUS,
    };
  }

  if (process.env.EXPO_OS === "android") {
    return {
      x: width / 2,
      y: height - Math.max(insets.bottom, 8) - NAV_TAB_BAR_HEIGHT / 2 - NAV_TAB_BAR_FAB_OVERHANG,
      radius: SLOT_BUTTON_RADIUS,
    };
  }

  if (HAS_DETACHED_CREATE_BUTTON) {
    const edgeOffset = FLOATING_BAR_MARGIN + FLOATING_BUTTON_RADIUS;
    return {
      x: I18nManager.isRTL ? insets.left + edgeOffset : width - insets.right - edgeOffset,
      y: height - FLOATING_BAR_MARGIN - FLOATING_BUTTON_RADIUS,
      radius: FLOATING_BUTTON_RADIUS,
    };
  }

  const tabWidth = width / IOS_TABS.length;
  const pillWidth = Math.min(72, tabWidth - 16);
  const bottom = Math.max(insets.bottom, 8);
  const slotX = tabWidth * CREATE_SLOT_INDEX + (tabWidth - pillWidth) / 2;
  const slotY = height - bottom - NAV_TAB_BAR_HEIGHT - 2;

  return {
    x: slotX + pillWidth / 2,
    y: slotY + NAV_TAB_BAR_HEIGHT / 2,
    radius: SLOT_BUTTON_RADIUS,
  };
}

/** On-screen center and radius of the global "+" create button. */
export function useCreateButtonCenter(): CreateButtonBox {
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  return getCreateButtonCenter({ width, height, insets });
}

/**
 * Highlight boxes for the native iOS tab bar, keyed by user-guide target id (`nav-<tab>`).
 * UIKit does not expose its item frames, so this mirrors its layout: five equal slots in the
 * classic bar, four equal slots in the floating Liquid Glass capsule beside the detached
 * Create button, or the iPhone Duo's rail.
 */
export function getIosTabBoxes(screen: Screen): Map<string, LayoutRectangle> {
  const create = getCreateButtonCenter(screen);
  const boxes = new Map<string, LayoutRectangle>([
    [
      "nav-create",
      {
        x: create.x - create.radius,
        y: create.y - create.radius,
        width: create.radius * 2,
        height: create.radius * 2,
      },
    ],
  ]);
  if (hasIosTabRail(screen.insets)) {
    const centerX = railCenterX(screen);
    const tabs = IOS_TABS.filter((tab) => tab !== "create");
    const firstTabY =
      railCreateCenterY(screen) - RAIL_CREATE_GAP - (tabs.length - 1) * RAIL_TAB_STRIDE;
    tabs.forEach((tab, index) => {
      boxes.set(`nav-${tab}`, {
        x: centerX - RAIL_BUTTON_RADIUS,
        y: firstTabY + index * RAIL_TAB_STRIDE - RAIL_BUTTON_RADIUS,
        width: RAIL_BUTTON_RADIUS * 2,
        height: RAIL_BUTTON_RADIUS * 2,
      });
    });
    return boxes;
  }

  const slotOf = (index: number, count: number) => (I18nManager.isRTL ? count - 1 - index : index);

  if (HAS_DETACHED_CREATE_BUTTON) {
    const tabs = IOS_TABS.filter((tab) => tab !== "create");
    const buttonEdge = create.radius + FLOATING_BAR_GAP;
    const barStart = I18nManager.isRTL
      ? create.x + buttonEdge
      : screen.insets.left + FLOATING_BAR_MARGIN;
    const barEnd = I18nManager.isRTL
      ? screen.width - screen.insets.right - FLOATING_BAR_MARGIN
      : create.x - buttonEdge;
    const slotWidth = (barEnd - barStart) / tabs.length;
    tabs.forEach((tab, index) => {
      boxes.set(`nav-${tab}`, {
        x: barStart + slotOf(index, tabs.length) * slotWidth + FLOATING_TAB_INSET,
        y: create.y - create.radius + FLOATING_TAB_INSET,
        width: slotWidth - FLOATING_TAB_INSET * 2,
        height: create.radius * 2 - FLOATING_TAB_INSET * 2,
      });
    });
    return boxes;
  }

  const slotWidth = screen.width / IOS_TABS.length;
  const pillWidth = Math.min(72, slotWidth - 16);
  const top = screen.height - Math.max(screen.insets.bottom, 8) - NAV_TAB_BAR_HEIGHT - 2;
  IOS_TABS.forEach((tab, index) => {
    if (tab === "create") return;
    boxes.set(`nav-${tab}`, {
      x: slotOf(index, IOS_TABS.length) * slotWidth + (slotWidth - pillWidth) / 2,
      y: top,
      width: pillWidth,
      height: NAV_TAB_BAR_HEIGHT,
    });
  });
  return boxes;
}
