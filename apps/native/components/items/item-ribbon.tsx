import { Text } from "@/components/ui/text";
import { getThemeMode } from "@/lib/theme";
import { cn } from "@/lib/utils";
import * as React from "react";
import { View } from "react-native";
import Animated, {
  Easing,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSequence,
  withTiming,
} from "react-native-reanimated";
import { useUniwind } from "uniwind";

const TACK_MS = 320;
const UNROLL_MS = 1000;
const PEEL_MS = 600;
const GLINT_MS = 600;

export type ItemRibbonPhase = "static" | "enter" | "exit";

/**
 * The satin gift ribbon stuck across a reserved / purchased item image, corner to corner.
 *
 * `enter` tacks it onto the top-right corner, then pulls the roll down the diagonal, leaving
 * the printed ribbon stuck down behind it, and a glint follows. `exit` peels it back the
 * same way, then calls `onExited`. `static` just shows it, for items that were already taken.
 */
export function ItemRibbon({
  purchased,
  label,
  isStamp,
  isDetail,
  phase: phaseProp,
  onExited,
}: {
  purchased: boolean;
  label: string;
  /** A custom label (a revealed name) instead of the uppercase status word. */
  isStamp: boolean;
  isDetail: boolean;
  /** Read on mount only; remount (change the key) to play another transition. */
  phase: ItemRibbonPhase;
  onExited?: () => void;
}) {
  const { theme } = useUniwind();
  const [phase] = React.useState(phaseProp);
  /** How much of the ribbon is stuck down, from the top-right corner. */
  const stuck = useSharedValue(phase === "enter" ? 0 : 1);
  const glint = useSharedValue(0);
  const handleExited = React.useEffectEvent(() => onExited?.());

  React.useEffect(() => {
    if (phase === "enter") {
      stuck.value = withSequence(
        withTiming(0.2, { duration: TACK_MS, easing: Easing.out(Easing.cubic) }),
        withTiming(1, { duration: UNROLL_MS, easing: Easing.bezier(0.5, 0, 0.35, 1) }),
      );
      glint.value = withDelay(
        TACK_MS + UNROLL_MS - 100,
        withTiming(1, { duration: GLINT_MS, easing: Easing.inOut(Easing.quad) }),
      );
    } else if (phase === "exit") {
      stuck.value = withTiming(0, { duration: PEEL_MS, easing: Easing.bezier(0.5, 0, 0.2, 1) });
      const timeout = setTimeout(handleExited, PEEL_MS);
      return () => clearTimeout(timeout);
    }
  }, [glint, phase, stuck]);

  // The clip slides in while its content slides back, so the ribbon is uncovered in place.
  const clipStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: `${(1 - stuck.value) * 100}%` }],
  }));
  const contentStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: `${(stuck.value - 1) * 100}%` }],
  }));
  const rollTrackStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: `${(0.5 - stuck.value) * 100}%` }],
  }));
  // The roll gets thinner as the ribbon runs out.
  const rollStyle = useAnimatedStyle(() => ({
    opacity: stuck.value === 1 ? 0 : 1,
    transform: [{ scaleX: interpolate(stuck.value, [0, 1], [1, 0.4]) }],
  }));
  const glintStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: `${(0.5 - glint.value) * 120}%` }],
  }));

  const height = isDetail ? 44 : 28;
  // Dark themes use light accents, except the default pink.
  const isLightColor = getThemeMode(theme) === "dark" && (purchased || theme !== "dark");
  const colorClassName = purchased ? "bg-success" : "bg-brand";

  return (
    <View
      pointerEvents="none"
      accessible={false}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      className="absolute inset-0 items-center justify-center overflow-hidden"
    >
      {/* The image is square, so 45° runs exactly corner to corner. */}
      <View
        className="w-[150%] justify-center"
        style={{ height: height + 24, transform: [{ rotate: "-45deg" }] }}
      >
        <Animated.View className="absolute inset-0 overflow-hidden" style={clipStyle}>
          <Animated.View className="size-full justify-center" style={contentStyle}>
            <View className="items-center justify-center overflow-hidden" style={{ height }}>
              <View className={cn("absolute inset-0 opacity-80", colorClassName)} />
              {/* Keeps the white label at WCAG AA on every accent, over any photo. */}
              <View
                className={cn("absolute inset-0", isLightColor ? "bg-black/45" : "bg-black/20")}
              />
              <View className="absolute inset-0 bg-linear-to-b from-white/12 via-white/0 to-black/12" />
              {/* Woven edges. */}
              <View className="absolute inset-x-0 top-[3px] h-hairline bg-white/30" />
              <View className="absolute inset-x-0 bottom-[3px] h-hairline bg-white/30" />
              {phase === "enter" ? (
                <Animated.View
                  className="absolute inset-0 items-center justify-center"
                  style={glintStyle}
                >
                  <View className="h-full w-16 bg-linear-to-r from-white/0 via-white/30 to-white/0" />
                </Animated.View>
              ) : null}
              <Text
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.7}
                className={cn(
                  "max-w-[58%] text-center font-bold text-white",
                  isDetail ? "text-base" : "text-xs",
                  !isStamp && "uppercase tracking-widest",
                )}
              >
                {label}
              </Text>
            </View>
          </Animated.View>
        </Animated.View>

        {phase === "static" ? null : (
          <Animated.View
            className="absolute inset-0 items-center justify-center"
            style={rollTrackStyle}
          >
            <Animated.View
              className={cn("overflow-hidden rounded-[3px]", colorClassName)}
              style={[
                {
                  width: height * 0.6,
                  height: height + 4,
                  boxShadow: "0 0 8px rgba(0, 0, 0, 0.4)",
                },
                rollStyle,
              ]}
            >
              <View className="absolute inset-0 bg-linear-to-r from-black/50 via-black/25 to-black/50" />
            </Animated.View>
          </Animated.View>
        )}
      </View>
    </View>
  );
}
