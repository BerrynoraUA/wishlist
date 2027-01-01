import { AnimatedPressable } from "@/components/ui/animated-pressable";
import { Icon } from "@/components/ui/icon";
import { GLASS_CAPSULE_STYLE, HAS_LIQUID_GLASS } from "@/components/ui/liquid-glass";
import { useHideBackButton } from "@/hooks/use-hide-back-button";
import { useFloatingBackButtonBottom, useHorizontalSafeArea } from "@/lib/layout";
import { motionDuration, useReducedMotion } from "@/lib/motion";
import { cn } from "@/lib/utils";
import { GlassView } from "expo-glass-effect";
import { useRouter } from "expo-router";
import { useGT } from "gt-react-native";
import { ArrowLeft, ChevronLeft } from "lucide-react-native";
import * as React from "react";
import { Pressable } from "react-native";
import Animated, {
  type SharedValue,
  useAnimatedReaction,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";

type FloatingBackButtonProps = {
  /** Defaults to `router.back()`. */
  onPress?: () => void;
  accessibilityLabel?: string;
  className?: string;
  withTabBar?: boolean;
  /** Slides the button off screen so it does not sit on the content being read. */
  scrolledAway?: boolean | SharedValue<boolean>;
};

/** Far enough past the screen edge to clear the button's own width and inset. */
const SCROLLED_AWAY_OFFSET = -80;
/** Roughly the push transition, so the glass lands as the screen settles. */
const MATERIALIZE_DELAY = 300;

/**
 * Shared floating "back" button used on detail screens.
 *
 * Lives at the bottom-left of the screen and computes a consistent bottom offset
 * across platforms, above the tab bar when present.
 */
export function FloatingBackButton({
  onPress,
  accessibilityLabel,
  className,
  scrolledAway = false,
  withTabBar = true,
}: FloatingBackButtonProps) {
  const t = useGT();
  const router = useRouter();
  const bottom = useFloatingBackButtonBottom(withTabBar);
  const horizontal = useHorizontalSafeArea();
  const [hidden] = useHideBackButton();
  const reduceMotion = useReducedMotion();
  const [materialized, setMaterialized] = React.useState(!HAS_LIQUID_GLASS);
  const iconOpacity = useSharedValue(HAS_LIQUID_GLASS ? 0 : 1);
  const iconStyle = useAnimatedStyle(() => ({ opacity: iconOpacity.get() }));
  const localScrolledAway = useSharedValue(
    typeof scrolledAway === "boolean" ? scrolledAway : false,
  );
  const scrolledAwayValue = typeof scrolledAway === "boolean" ? localScrolledAway : scrolledAway;
  const awayProgress = useSharedValue(typeof scrolledAway === "boolean" && scrolledAway ? 1 : 0);

  React.useEffect(() => {
    if (typeof scrolledAway === "boolean") {
      localScrolledAway.set(scrolledAway);
    }
  }, [localScrolledAway, scrolledAway]);

  const [isAway, setIsAway] = React.useState(
    typeof scrolledAway === "boolean" ? scrolledAway : false,
  );

  useAnimatedReaction(
    () => scrolledAwayValue.get(),
    (away, previous) => {
      if (previous === null) {
        awayProgress.set(away ? 1 : 0);
        return;
      }
      if (away === previous) return;
      scheduleOnRN(setIsAway, away);
      awayProgress.set(
        withTiming(away ? 1 : 0, { duration: reduceMotion ? 0 : motionDuration.normal }),
      );
    },
    [awayProgress, reduceMotion, scrolledAwayValue],
  );

  const containerStyle = useAnimatedStyle(() => ({
    opacity: 1 - awayProgress.get(),
    transform: [{ translateX: awayProgress.get() * SCROLLED_AWAY_OFFSET }],
  }));

  // iOS 26: the glass materializes once the screen has come in, like a system bar button,
  // instead of arriving already drawn.
  React.useEffect(() => {
    if (!HAS_LIQUID_GLASS) return;
    const timeout = setTimeout(() => {
      setMaterialized(true);
      iconOpacity.set(withTiming(1, { duration: reduceMotion ? 0 : motionDuration.normal }));
    }, MATERIALIZE_DELAY);
    return () => clearTimeout(timeout);
  }, [iconOpacity, reduceMotion]);

  if (hidden && withTabBar) return null;

  const label = accessibilityLabel ?? t("Back");
  const handlePress = onPress ?? (() => router.back());
  // `left` follows the reading direction (React Native swaps it under RTL), so the
  // button keeps to the leading edge and clears whichever side has an inset.
  const position = { bottom, left: horizontal.left + 12 };
  const containerProps = {
    accessibilityElementsHidden: isAway,
    importantForAccessibility: (isAway ? "no-hide-descendants" : "auto") as
      | "no-hide-descendants"
      | "auto",
    pointerEvents: (isAway ? "none" : "box-none") as "none" | "box-none",
    className: cn("absolute z-50", className),
  };

  if (HAS_LIQUID_GLASS) {
    return (
      <Animated.View {...containerProps} style={[position, containerStyle]}>
        <GlassView
          isInteractive
          glassEffectStyle={{ style: materialized ? "regular" : "none", animate: !reduceMotion }}
          style={GLASS_CAPSULE_STYLE}
        >
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={label}
            onPress={handlePress}
            className="size-14 items-center justify-center"
          >
            <Animated.View style={iconStyle}>
              <Icon as={ChevronLeft} className="size-7 text-text" />
            </Animated.View>
          </Pressable>
        </GlassView>
      </Animated.View>
    );
  }

  return (
    <Animated.View {...containerProps} style={[position, containerStyle]}>
      <AnimatedPressable
        accessibilityRole="button"
        accessibilityLabel={label}
        onPress={handlePress}
        className={cn(
          "size-14 items-center justify-center rounded-full border border-glass-border bg-glass-bg shadow-lg",
          process.env.EXPO_OS === "android" &&
            "size-12 overflow-hidden border-border bg-card-bg shadow-md",
        )}
      >
        <Icon
          as={process.env.EXPO_OS === "android" ? ArrowLeft : ChevronLeft}
          className="size-7 text-text android:size-6 android:text-brand"
        />
      </AnimatedPressable>
    </Animated.View>
  );
}
