import { Button } from "@/components/ui/button";
import { Text } from "@/components/ui/text";
import { motionDuration } from "@/lib/motion";
import { physicalLeft } from "@/lib/rtl";
import { useGT } from "gt-react-native";
import {
  I18nManager,
  ScrollView,
  View,
  type LayoutChangeEvent,
  type ViewStyle,
} from "react-native";
import Animated, { FadeIn, ReduceMotion } from "react-native-reanimated";

export const guideEntering = FadeIn.duration(motionDuration.fast).reduceMotion(ReduceMotion.System);

export type GuideHintContent = {
  text: string;
  next: { onPress: () => void; pending: boolean; last: boolean } | null;
};

export function GuideHintBody({ text, next }: GuideHintContent) {
  const t = useGT();
  return (
    <>
      <Text accessibilityLiveRegion="polite" className="text-xs font-bold leading-4 text-text">
        {text}
      </Text>
      {next ? (
        <Button
          size="sm"
          disabled={next.pending}
          onPress={next.onPress}
          hitSlop={8}
          className="min-h-8 self-end rounded-md px-3"
        >
          <Text>{next.last ? t("Done") : t("Next")}</Text>
        </Button>
      ) : null}
    </>
  );
}

export function GuideHint({
  hint,
  style,
  side,
  arrowLeft,
  onLayout,
}: {
  hint: GuideHintContent;
  style: ViewStyle;
  side: "top" | "bottom";
  arrowLeft: number;
  onLayout: (event: LayoutChangeEvent) => void;
}) {
  const arrowClassName =
    side === "top"
      ? I18nManager.isRTL
        ? "-bottom-1.25 border-b border-s"
        : "-bottom-1.25 border-b border-e"
      : I18nManager.isRTL
        ? "-top-1.25 border-e border-t"
        : "-top-1.25 border-s border-t";

  return (
    <Animated.View
      entering={guideEntering}
      className="absolute z-50 rounded-lg border border-border bg-card-bg"
      onLayout={onLayout}
      style={style}
    >
      <View
        pointerEvents="none"
        className={`absolute size-3 rotate-45 border-border bg-card-bg ${arrowClassName}`}
        style={physicalLeft(arrowLeft)}
      />
      <ScrollView
        nestedScrollEnabled
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        contentContainerClassName="gap-2 px-3 py-2"
        style={{ flexGrow: 0 }}
      >
        <GuideHintBody {...hint} />
      </ScrollView>
    </Animated.View>
  );
}
