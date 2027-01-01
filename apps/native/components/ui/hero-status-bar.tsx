import { useIsFocused } from "expo-router";
import { StatusBar } from "expo-status-bar";
import * as React from "react";
import { type SharedValue, useAnimatedReaction, useSharedValue } from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";

/**
 * Keeps status bar content light while a screen with a dark hero or image behind the
 * status bar is focused. Light theme would otherwise draw dark icons on the dark art.
 * Pass `active={false}` (or a `SharedValue<boolean>`) once the hero has scrolled away, so
 * the icons go back to the theme's without re-rendering the parent screen.
 */
export function HeroStatusBar({ active = true }: { active?: boolean | SharedValue<boolean> }) {
  const focused = useIsFocused();
  const isStatic = typeof active === "boolean";
  const [sharedActive, setSharedActive] = React.useState(true);
  const fallback = useSharedValue(true);
  const activeValue = isStatic ? fallback : active;

  useAnimatedReaction(
    () => (isStatic ? null : activeValue.get()),
    (current, previous) => {
      if (current === null || current === previous) return;
      scheduleOnRN(setSharedActive, current);
    },
    [activeValue, isStatic],
  );

  const isActive = isStatic ? active : sharedActive;
  return focused && isActive ? <StatusBar style="light" /> : null;
}
