import { motionDuration, useReducedMotion } from "@/lib/motion";
import * as React from "react";
import Animated, {
  type SharedValue,
  useAnimatedReaction,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

/**
 * Keeps scrolled content from running under the transparent status bar, where it hides the
 * icons on light photos and collides with them on text.
 */
export function StatusBarScrim({ visible = true }: { visible?: boolean | SharedValue<boolean> }) {
  const insets = useSafeAreaInsets();
  const reduceMotion = useReducedMotion();
  const localVisible = useSharedValue(typeof visible === "boolean" ? visible : false);
  const visibleValue = typeof visible === "boolean" ? localVisible : visible;
  const opacity = useSharedValue(typeof visible === "boolean" && visible ? 1 : 0);
  const style = useAnimatedStyle(() => ({ opacity: opacity.get() }));

  React.useEffect(() => {
    if (typeof visible === "boolean") {
      localVisible.set(visible);
    }
  }, [localVisible, visible]);

  useAnimatedReaction(
    () => visibleValue.get(),
    (isVisible, previous) => {
      if (previous === null) {
        opacity.set(isVisible ? 1 : 0);
        return;
      }
      if (isVisible === previous) return;
      opacity.set(
        withTiming(isVisible ? 1 : 0, { duration: reduceMotion ? 0 : motionDuration.fast }),
      );
    },
    [opacity, reduceMotion, visibleValue],
  );

  return (
    <Animated.View
      pointerEvents="none"
      className="absolute inset-x-0 top-0 z-40 bg-bg"
      style={[{ height: insets.top }, style]}
    />
  );
}
