import { AnimatedMascot, type MascotVariant } from "@/components/shared/animated-mascot";
import { Text } from "@/components/ui/text";
import * as React from "react";
import { View } from "react-native";
import Animated, { Easing, FadeIn } from "react-native-reanimated";

export type { MascotVariant };

export function MascotEmptyState({
  message,
  variant,
  compact = false,
}: {
  message: string;
  variant: MascotVariant;
  compact?: boolean;
}) {
  const size = compact ? 96 : 176;
  // Defer synchronous mascot baking + Reanimated JSI worklet serialization by one frame
  // so tab switches paint immediately while reserving the exact mascot box.
  const [ready, setReady] = React.useState(false);

  React.useEffect(() => {
    const frame = requestAnimationFrame(() => setReady(true));
    return () => cancelAnimationFrame(frame);
  }, []);

  return (
    <View className="items-center justify-center gap-3 p-4">
      {/* The canvas is empty below the feet: without this the message floats away. */}
      <View style={{ width: size, height: size, marginBottom: -size * 0.1 }}>
        {ready ? <AnimatedMascot variant={variant} size={size} /> : null}
      </View>
      <Animated.View entering={FadeIn.delay(120).duration(280).easing(Easing.inOut(Easing.quad))}>
        <Text className="text-center text-sm font-semibold text-text-muted">{message}</Text>
      </Animated.View>
    </View>
  );
}
