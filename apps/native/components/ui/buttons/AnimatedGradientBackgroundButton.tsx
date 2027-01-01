import { ReactElement, useEffect, useState } from "react";
import { AnimatedPressable } from "@/components/ui/animated-pressable";
import { ActivityIndicator, View } from "react-native";
import Animated, {
  cancelAnimation,
  Easing,
  interpolate,
  useAnimatedStyle,
  useDerivedValue,
  useSharedValue,
  withRepeat,
  withTiming,
} from "react-native-reanimated";
import { cn } from "@/lib/utils";
import { Text } from "@/components/ui/text";
import {
  animatedButtonDisabledClassName,
  animatedButtonTextClassName,
} from "@/components/ui/buttons/button-styles";

export interface AnimatedGradientBackgroundButtonProps {
  accessibilityHint?: string;
  accessibilityLabel?: string;
  Icon?: ReactElement;
  isDisabled?: boolean;
  isLoading?: boolean;
  onPress: () => void;
  title: string;
  variant?: "default" | "brand";
  /** Round icon-only button; `title` then only serves as the accessibility label fallback. */
  iconOnly?: boolean;
}

const HEIGHT = 44;

export const AnimatedGradientBackgroundButton = ({
  accessibilityHint,
  accessibilityLabel,
  Icon,
  isDisabled = false,
  isLoading = false,
  onPress,
  title,
  variant = "default",
  iconOnly = false,
}: AnimatedGradientBackgroundButtonProps) => {
  const transition = useSharedValue(0);
  const [outerContainerWidth, setOuterContainerWidth] = useState(0);

  useEffect(() => {
    transition.set(withRepeat(withTiming(1, { duration: 2000, easing: Easing.linear }), -1, true));

    return () => {
      cancelAnimation(transition);
    };
  }, [transition]);

  const translateX = useDerivedValue(() =>
    interpolate(transition.get(), [0, 1], [-2 * outerContainerWidth, 0]),
  );

  const animatedGradientContainerStyle = useAnimatedStyle(() => ({
    transform: [
      {
        translateX: translateX.get(),
      },
    ],
  }));

  return (
    <AnimatedPressable
      accessibilityHint={accessibilityHint}
      accessibilityLabel={accessibilityLabel ?? (iconOnly ? title : undefined)}
      accessibilityRole="button"
      accessibilityState={{
        busy: isLoading,
        disabled: isDisabled || isLoading,
      }}
      disabled={isDisabled || isLoading}
      hitSlop={16}
      onPress={onPress}
      style={{ flexShrink: 0 }}
    >
      {({ pressed }) => (
        <View
          onLayout={({ nativeEvent }) => setOuterContainerWidth(nativeEvent.layout.width)}
          className={cn(
            "h-11 overflow-hidden shadow-sm shadow-black/5",
            variant === "brand"
              ? "rounded-lg border border-brand-button-border bg-brand-button"
              : "rounded-md bg-primary",
            iconOnly && "w-11 rounded-full",
            isDisabled && animatedButtonDisabledClassName,
          )}
        >
          <Animated.View
            className={cn(
              "absolute bg-linear-135",
              variant === "brand"
                ? "from-brand-button via-brand/30 to-brand-button"
                : "from-primary via-accent-foreground to-primary dark:via-primary",
            )}
            style={[
              animatedGradientContainerStyle,
              {
                height: HEIGHT,
                width: outerContainerWidth * 3,
              },
            ]}
          />
          <View
            className={cn(
              "h-11 flex-row items-center justify-center gap-2 px-4 py-2",
              variant === "brand" ? "rounded-lg" : "rounded-md",
              iconOnly && "rounded-full px-0",
              pressed && (variant === "brand" ? "bg-brand/15" : "bg-primary/20"),
            )}
          >
            {isLoading ? (
              <ActivityIndicator
                colorClassName={
                  variant === "brand"
                    ? "accent-brand-button-foreground"
                    : "accent-primary-foreground"
                }
                size="small"
              />
            ) : (
              <>
                {Icon}
                {iconOnly ? null : (
                  <Text
                    numberOfLines={1}
                    className={
                      variant === "brand"
                        ? "shrink text-sm font-medium text-brand-button-foreground"
                        : animatedButtonTextClassName
                    }
                  >
                    {title}
                  </Text>
                )}
              </>
            )}
          </View>
        </View>
      )}
    </AnimatedPressable>
  );
};
