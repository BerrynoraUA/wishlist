import { useIsOnline } from "@/hooks/use-is-online";
import * as React from "react";
import { Dimensions, I18nManager, useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

export const NAV_TAB_BAR_HEIGHT = process.env.EXPO_OS === "android" ? 60 : 58;
export const NAV_TAB_BAR_BACKDROP_OFFSET = 4;
/** Headroom above the pill so the raised Create button can overhang it. */
export const NAV_TAB_BAR_FAB_OVERHANG = 18;
export const NAV_TAB_BAR_TOP_PADDING = NAV_TAB_BAR_FAB_OVERHANG + 4;
export const NAV_TAB_BAR_MIN_BOTTOM_INSET = 8;

/** Breathing room between the last row and the tab bar. */
const CONTENT_BOTTOM_SPACING = 16;

/** The iOS Offline badge floats this far above the tab bar. */
export const OFFLINE_BADGE_TAB_BAR_GAP = 12;
/** Rendered height of the iOS Offline badge: one line of `text-xs` plus `py-1.5` and its border. */
export const OFFLINE_BADGE_HEIGHT = 30;

/**
 * Horizontal safe-area insets as values for `left`/`right` style props. Insets are
 * physical, but React Native swaps `left` and `right` styles under RTL, so they are
 * swapped back here: the iPhone Duo's camera column and tab rail stay on the right
 * whatever the language.
 */
export function useHorizontalSafeArea() {
  const { left, right } = useSafeAreaInsets();
  return I18nManager.isRTL ? { left: right, right: left } : { left, right };
}

/** The shared window-edge clearance used by bottom tabs and native sheets. */
export function useBottomSafeAreaPadding() {
  const insets = useSafeAreaInsets();

  return Math.max(insets.bottom, NAV_TAB_BAR_MIN_BOTTOM_INSET);
}

/**
 * Bottom padding a scrolling screen needs so its last row is not left under the tab bar.
 *
 * Both bars are drawn over the content, and neither insets a list on its own. iOS could
 * do it natively, but only for the first scroll view in the first descendant chain of the
 * tab screen — screens that render a `PinnedListHeader` or a backdrop first silently miss
 * out. `IosTabBar` therefore opts every tab out of it (`disableAutomaticContentInsets`) and
 * both platforms pad here instead: the translucent iOS bar is part of the screen's bottom
 * safe-area inset, while the Android pill is a plain floating view we measure ourselves.
 */
export function useTabBarContentPadding(spacing = CONTENT_BOTTOM_SPACING) {
  const insets = useSafeAreaInsets();
  const isOnline = useIsOnline();

  if (process.env.EXPO_OS !== "android") {
    // While offline, the floating badge would otherwise sit on top of the last row.
    const offlineBadge = isOnline ? 0 : OFFLINE_BADGE_TAB_BAR_GAP + OFFLINE_BADGE_HEIGHT;
    return insets.bottom + spacing + offlineBadge;
  }

  return (
    NAV_TAB_BAR_TOP_PADDING +
    NAV_TAB_BAR_HEIGHT +
    Math.max(insets.bottom, NAV_TAB_BAR_MIN_BOTTOM_INSET) +
    spacing
  );
}

const FLOATING_BACK_BUTTON_SIZE = 56;
const FLOATING_BACK_BUTTON_TAB_BAR_GAP = 12;
/** On Android the raised Create button overhangs the tab bar's pill. */
const FLOATING_BACK_BUTTON_ANDROID_CLEARANCE = 18;

/**
 * Distance from the window's bottom edge to the floating back button.
 *
 * The iOS tab bar is already part of the bottom safe-area inset (see
 * `useTabBarContentPadding`), so only the floating Android pill is added on top.
 */
export function useFloatingBackButtonBottom(withTabBar = true) {
  const windowEdge = useBottomSafeAreaPadding();
  const tabBar =
    withTabBar && process.env.EXPO_OS === "android"
      ? NAV_TAB_BAR_HEIGHT + FLOATING_BACK_BUTTON_ANDROID_CLEARANCE
      : 0;

  return windowEdge + tabBar + FLOATING_BACK_BUTTON_TAB_BAR_GAP;
}

/** Bottom padding that leaves a list's last row clear of the floating back button as well. */
export function useFloatingBackButtonContentPadding(withTabBar = true) {
  return (
    useFloatingBackButtonBottom(withTabBar) + FLOATING_BACK_BUTTON_SIZE + CONTENT_BOTTOM_SPACING
  );
}

const SCREEN_GUTTER = 16;
const WIDE_SAFE_WIDTH = 768;

export type GridGaps = { compact: number; wide: number };
const DEFAULT_GRID_GAPS: GridGaps = { compact: 14, wide: 18 };
export const FEED_GRID_GAPS: GridGaps = { compact: 16, wide: 22 };

export type ContentLayoutOptions = {
  maxWidth?: number;
  /** Narrowest a card may get before the grid drops a column. */
  minCardWidth?: number;
  maxColumns?: number;
  gaps?: GridGaps;
};

/**
 * The centered content column of a screen and the card grid inside it.
 *
 * The column lives in the horizontal safe area: on the iPhone Duo the right inset
 * holds the camera column and the vertical tab rail. A block styled with
 * `contentStyle` centers in that safe area while full-bleed backgrounds around it
 * still run edge to edge.
 */
export function computeContentLayout({
  windowWidth,
  insetLeft,
  insetRight,
  maxWidth = Infinity,
  minCardWidth = 0,
  maxColumns = 1,
  gaps = DEFAULT_GRID_GAPS,
}: ContentLayoutOptions & { windowWidth: number; insetLeft: number; insetRight: number }) {
  const safeWidth = windowWidth - insetLeft - insetRight;
  const contentWidth = Math.min(safeWidth - SCREEN_GUTTER * 2, maxWidth);
  const gridGap = safeWidth >= WIDE_SAFE_WIDTH ? gaps.wide : gaps.compact;
  const fit = Math.floor((contentWidth + gridGap) / (minCardWidth + gridGap));
  const columns = Math.max(1, Math.min(fit, maxColumns));
  const cardWidth = (contentWidth - gridGap * (columns - 1)) / columns;

  const contentStyle = {
    alignSelf: "center",
    width: contentWidth,
    marginLeft: insetLeft,
    marginRight: insetRight,
  } as const;

  return { insetLeft, insetRight, contentWidth, contentStyle, gridGap, columns, cardWidth };
}

/** Memoized so `contentStyle` keeps its identity in render callbacks and `extraData`. */
export function useContentLayout({
  maxWidth,
  minCardWidth,
  maxColumns,
  gaps,
}: ContentLayoutOptions = {}) {
  const { width } = useWindowDimensions();
  const { left, right } = useHorizontalSafeArea();

  return React.useMemo(
    () =>
      computeContentLayout({
        windowWidth: width,
        insetLeft: left,
        insetRight: right,
        maxWidth,
        minCardWidth,
        maxColumns,
        gaps,
      }),
    [width, left, right, maxWidth, minCardWidth, maxColumns, gaps],
  );
}

let cachedFontScale: number | null = null;
const fontScaleListeners = new Set<() => void>();
let fontScaleSubscription: ReturnType<typeof Dimensions.addEventListener> | null = null;

function getFontScale() {
  if (cachedFontScale === null) {
    cachedFontScale = Dimensions.get("window").fontScale;
  }
  return cachedFontScale;
}

function subscribeFontScale(listener: () => void) {
  fontScaleListeners.add(listener);
  if (!fontScaleSubscription) {
    cachedFontScale = Dimensions.get("window").fontScale;
    fontScaleSubscription = Dimensions.addEventListener("change", ({ window }) => {
      if (cachedFontScale === window.fontScale) return;
      cachedFontScale = window.fontScale;
      fontScaleListeners.forEach((notify) => notify());
    });
  }

  return () => {
    fontScaleListeners.delete(listener);
    if (fontScaleListeners.size === 0) {
      fontScaleSubscription?.remove();
      fontScaleSubscription = null;
    }
  };
}

/**
 * The height text takes at the user's font size, given its height at the default one. Cards
 * reserve room for their longest text with it, so short and long content give equal cards.
 */
export function useTextHeight(height: number) {
  return height * React.useSyncExternalStore(subscribeFontScale, getFontScale, getFontScale);
}

export function chunkRows<T>(items: readonly T[], columns: number): T[][] {
  const rows: T[][] = [];
  for (let index = 0; index < items.length; index += columns) {
    rows.push(items.slice(index, index + columns));
  }
  return rows;
}
