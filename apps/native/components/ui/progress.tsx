import { cn } from "@/lib/utils";
import { motionSpring } from "@/lib/motion";
import * as ProgressPrimitive from "@rn-primitives/progress";
import * as React from "react";
import { I18nManager } from "react-native";
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from "react-native-reanimated";

function Progress({
  className,
  value,
  indicatorClassName,
  ...props
}: React.ComponentProps<typeof ProgressPrimitive.Root> & {
  indicatorClassName?: string;
}) {
  return (
    <ProgressPrimitive.Root
      className={cn("bg-primary/20 relative h-2 w-full overflow-hidden rounded-full", className)}
      {...props}
    >
      <Indicator value={value} className={indicatorClassName} />
    </ProgressPrimitive.Root>
  );
}

export { Progress };

const Indicator = NativeIndicator;

type IndicatorProps = {
  value: number | undefined | null;
  className?: string;
};

function toScale(value: number | undefined | null) {
  const clamped = Math.min(100, Math.max(0, value ?? 0));
  return 0.01 + (clamped / 100) * 0.99;
}

function NativeIndicator({ value, className }: IndicatorProps) {
  const target = toScale(value);
  const scale = useSharedValue(target);

  React.useEffect(() => {
    scale.set(withSpring(target, { ...motionSpring.navPill, overshootClamping: true }));
  }, [scale, target]);

  const indicator = useAnimatedStyle(() => ({
    transform: [{ scaleX: scale.get() }],
  }));

  return (
    <ProgressPrimitive.Indicator asChild>
      <Animated.View
        style={[{ transformOrigin: I18nManager.isRTL ? "right" : "left" }, indicator]}
        className={cn("bg-foreground h-full w-full", className)}
      />
    </ProgressPrimitive.Indicator>
  );
}
