import { chooseGiftDesign, rememberGiftDesign } from "@/components/items/gift-design-choice";
import { GiftPackaging } from "@/components/items/gift-packaging";
import { PACKAGING_STOPS, type Packaging } from "@/components/items/gift-packaging-geometry";
import { BottomSheet, type BottomSheetRef } from "@/components/ui/bottom-sheet";
import { Button } from "@/components/ui/button";
import { SLIDER_HEIGHT } from "@/components/ui/slide-motion";
import { SliderDust, SlideToConfirm, type SlideTone } from "@/components/ui/slide-to-confirm";
import { Text } from "@/components/ui/text";
import { hapticImpact, hapticSelection } from "@/lib/haptics";
import { useReducedMotion } from "@/lib/motion";
import type { TranslateFn } from "@/lib/translate-fn";
import type { Item } from "@wishlist/backend/types/item";
import { useGT } from "gt-react-native";
import * as React from "react";
import { AccessibilityInfo, useWindowDimensions, View } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import Animated, {
  Easing,
  interpolate,
  runOnJS,
  type SharedValue,
  useAnimatedReaction,
  useAnimatedStyle,
  useDerivedValue,
  useSharedValue,
  withDelay,
  withSpring,
  withTiming,
} from "react-native-reanimated";

export type GiftAction = "reserve" | "release" | "buy" | "undo";
export type GiftRequest = { action: GiftAction; item: Item };

/** Buying and undoing toggle the purchase; the other two toggle the reservation. */
export function isPurchaseAction(action: GiftAction) {
  return action === "buy" || action === "undo";
}

type GiftActionConfig = {
  packaging: Packaging;
  /** Release and undo start packed, and the slide unpacks. */
  packs: boolean;
  tone: SlideTone;
  title: string;
  slideLabel: string;
  doneTitle: string;
};

function getGiftActionConfig(t: TranslateFn, action: GiftAction) {
  const configs: Record<GiftAction, GiftActionConfig> = {
    reserve: {
      packaging: "paper",
      packs: true,
      tone: "brand",
      title: t("Reserve this gift?"),
      slideLabel: t("Slide to reserve"),
      doneTitle: t("Reserved!"),
    },
    release: {
      packaging: "paper",
      packs: false,
      tone: "default",
      title: t("Release reservation?"),
      slideLabel: t("Slide to release"),
      doneTitle: t("Released"),
    },
    buy: {
      packaging: "box",
      packs: true,
      tone: "buy",
      title: t("Mark as purchased?"),
      slideLabel: t("Slide to mark as purchased"),
      doneTitle: t("Purchased!"),
    },
    undo: {
      packaging: "box",
      packs: false,
      tone: "destructive",
      title: t("Mark as not purchased?"),
      slideLabel: t("Slide to undo"),
      doneTitle: t("Not purchased"),
    },
  };
  return configs[action];
}

/** Celebration timeline, in ms from the commit. */
const GIFT_AWAY_AT = 350;
const POP_AT = 800;
/** The spring reaches full size here. */
const LAND_AT = 960;
const RIPPLE_AT = 850;
const WORDS_AT = 950;
const BUTTON_AT = 1200;
const CLOCK_MS = 1700;
const REDUCED_CLOCK_MS = 250;

const CONTENT_INSET = 20;
/** On a tablet the full width would push the slider off the screen. */
const MAX_PHOTO_WIDTH = 440;

/**
 * Confirms reserving, releasing, buying or undoing a gift with a slide that packs or unpacks
 * it. `onConfirm` fires once, when the slide completes, and `onClose` after the sheet is gone.
 * What the sheet shows is fixed when it opens: confirming flips the item's status right away,
 * and the celebration must not follow it.
 */
export function GiftConfirmSheet({
  request,
  onClose,
  onConfirm,
}: {
  request: GiftRequest | null;
  onClose: () => void;
  onConfirm: (request: GiftRequest) => void;
}) {
  const sheetRef = React.useRef<BottomSheetRef>(null);
  // Unmounting a presented TrueSheet leaves its snapshot on screen on iOS, so the sheet stays
  // mounted until it has been dismissed, even when the caller drops the request first.
  const [shown, setShown] = React.useState(request);
  if (request && !shown) setShown(request);

  React.useEffect(() => {
    if (request || !shown) return;
    const sheet = sheetRef.current;
    if (!sheet) {
      setShown(null);
      return;
    }
    void sheet.dismiss().finally(() => setShown(null));
  }, [request, shown]);

  if (!shown) return null;

  return (
    <BottomSheet
      ref={sheetRef}
      detents={["auto"]}
      onDidDismiss={() => {
        setShown(null);
        if (request) onClose();
      }}
    >
      {/* Android renders the sheet in its own layout, so the slider needs its own root. */}
      <GestureHandlerRootView style={{ flexGrow: 0, paddingBottom: 12 }}>
        <GiftConfirmContent
          request={shown}
          onConfirm={() => onConfirm(shown)}
          onDone={() => void sheetRef.current?.dismiss()}
        />
      </GestureHandlerRootView>
    </BottomSheet>
  );
}

function GiftConfirmContent({
  request: { action, item },
  onConfirm,
  onDone,
}: {
  request: GiftRequest;
  onConfirm: () => void;
  onDone: () => void;
}) {
  const t = useGT();
  const reduceMotion = useReducedMotion();
  const { packaging, packs, tone, title, slideLabel, doneTitle } = getGiftActionConfig(t, action);
  const [design] = React.useState(() => chooseGiftDesign(packaging, item.id, packs));
  const [phase, setPhase] = React.useState<"slide" | "celebrate" | "done">("slide");
  const [size, setSize] = React.useState({ width: 0, height: 0 });
  const window = useWindowDimensions();
  // The sheet can be narrower than the window, so the window only stands in until layout.
  const photoWidth = Math.min(
    (size.width || window.width) - CONTENT_INSET * 2,
    window.height / 2,
    MAX_PHOTO_WIDTH,
  );
  const confirmed = phase !== "slide";
  // Reanimated can lose the last frame of a style when JS stalls, and the next render then
  // brings an old one back. Mounting afresh at the end starts from the final values.
  const mount = phase === "done" ? "done" : "moving";
  const result = confirmed ? (packs ? "packed" : "loose") : null;

  const progress = useSharedValue(0);
  const clock = useSharedValue(0);
  const pop = useSharedValue(0);
  const packed = useDerivedValue(() => {
    const done = Math.min(1, Math.max(0, progress.value));
    return packs ? done : 1 - done;
  });

  const stops = PACKAGING_STOPS[packaging];
  useAnimatedReaction(
    () => stops.filter((stop) => packed.value >= stop).length,
    (landed, previous) => {
      if (previous !== null && landed !== previous) runOnJS(hapticSelection)();
    },
  );
  useAnimatedReaction(
    () => clock.value >= LAND_AT,
    (landed, previous) => {
      if (landed && previous === false && !reduceMotion) runOnJS(hapticImpact)();
    },
  );

  function handleConfirm() {
    hapticImpact();
    if (packs) rememberGiftDesign(packaging, item.id, design);
    onConfirm();
    AccessibilityInfo.announceForAccessibility(`${doneTitle} ${item.name}`);
    setPhase("celebrate");
    const duration = reduceMotion ? REDUCED_CLOCK_MS : CLOCK_MS;
    clock.value = withTiming(CLOCK_MS, { duration, easing: Easing.linear }, (finished) => {
      if (finished) runOnJS(setPhase)("done");
    });
    if (!reduceMotion) {
      pop.value = withDelay(POP_AT, withSpring(1, { damping: 11, stiffness: 170, mass: 0.8 }));
    }
  }

  /**
   * Progress of one step of the timeline. With reduced motion every step is the same fade.
   * Takes the time instead of reading `clock`: a style only follows the shared values it
   * reads itself.
   */
  function during(now: number, from: number, to: number) {
    "worklet";
    return interpolate(now, reduceMotion ? [0, CLOCK_MS] : [from, to], [0, 1], "clamp");
  }

  const sliderStyle = useAnimatedStyle(() => ({ opacity: 1 - during(clock.value, 0, 220) }));
  const nameStyle = useAnimatedStyle(() => ({ opacity: 1 - during(clock.value, 220, 450) }));
  const titleStyle = useAnimatedStyle(() => ({ opacity: 1 - during(clock.value, 520, 750) }));
  const buttonStyle = useAnimatedStyle(() => ({
    opacity: during(clock.value, BUTTON_AT, BUTTON_AT + 300),
  }));
  const giftStyle = useAnimatedStyle(() => {
    if (reduceMotion || clock.value < GIFT_AWAY_AT) return { opacity: 1, transform: [] };
    if (clock.value < POP_AT) {
      const away = during(clock.value, GIFT_AWAY_AT, 600);
      return { opacity: 1 - away, transform: [{ scale: 1 - away * 0.15 }] };
    }
    return {
      opacity: during(clock.value, POP_AT, POP_AT + 120),
      // Up a little, which leaves the done title its line below. The photo fills the width, so
      // it starts larger: less overshoot keeps it inside the sheet.
      transform: [
        { translateY: -20 },
        { scale: packs ? 0.4 + pop.value * 0.6 : 0.75 + pop.value * 0.25 },
      ],
    };
  });

  const doneTitleWords = splitWords(doneTitle);

  return (
    <View
      className="gap-3 pt-5"
      style={{ paddingHorizontal: CONTENT_INSET }}
      onLayout={({ nativeEvent: { layout } }) =>
        setSize({ width: layout.width, height: layout.height })
      }
    >
      <Animated.View
        key={`title-${mount}`}
        style={titleStyle}
        accessibilityElementsHidden={confirmed}
        importantForAccessibility={confirmed ? "no-hide-descendants" : "auto"}
      >
        <Text
          role="heading"
          numberOfLines={1}
          adjustsFontSizeToFit
          className="text-center text-lg font-extrabold leading-6 text-text"
        >
          {title}
        </Text>
      </Animated.View>

      <View
        pointerEvents="none"
        className="items-center justify-center"
        style={{ height: photoWidth }}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
      >
        {phase === "celebrate" && !reduceMotion
          ? [0, 1, 2].map((index) => (
              <Ripple key={index} index={index} clock={clock} tone={tone} size={photoWidth * 1.2} />
            ))
          : null}
        {/* Android fades every layer on its own otherwise, and the photo shows through the box. */}
        <Animated.View needsOffscreenAlphaCompositing style={giftStyle}>
          <GiftPackaging
            // A loose photo stays mounted: loading it again would flash.
            key={result === "packed" ? "packed" : "open"}
            packaging={packaging}
            design={design}
            packed={packed}
            result={result}
            width={photoWidth}
            item={item}
          />
        </Animated.View>
      </View>

      <View key={`name-${mount}`} className="min-h-14 justify-center">
        <Animated.View
          style={nameStyle}
          accessibilityElementsHidden={confirmed}
          importantForAccessibility={confirmed ? "no-hide-descendants" : "auto"}
        >
          <Text
            numberOfLines={2}
            className="text-center text-lg font-extrabold leading-6 text-text"
          >
            {item.name}
          </Text>
        </Animated.View>
        {confirmed ? (
          <View
            accessible
            accessibilityLabel={`${doneTitle} ${item.name}`}
            className="absolute inset-x-0 bottom-0 items-center"
          >
            <View className="flex-row flex-wrap justify-center gap-x-1.5">
              {doneTitleWords.map((word, index) => (
                <WaveWord key={index} index={index} clock={clock} still={reduceMotion}>
                  <Text
                    maxFontSizeMultiplier={1.3}
                    className="text-center text-2xl font-extrabold leading-8 text-text"
                  >
                    {word}
                  </Text>
                </WaveWord>
              ))}
            </View>
            <View className="flex-row flex-wrap justify-center gap-x-1.5">
              {splitWords(item.name).map((word, index) => (
                <WaveWord
                  key={index}
                  index={doneTitleWords.length + index}
                  clock={clock}
                  still={reduceMotion}
                >
                  <Text
                    numberOfLines={2}
                    maxFontSizeMultiplier={1.3}
                    className="text-center text-base font-semibold leading-6 text-text-muted"
                  >
                    {word}
                  </Text>
                </WaveWord>
              ))}
            </View>
          </View>
        ) : null}
      </View>

      <View key={`button-${mount}`} style={{ height: SLIDER_HEIGHT }}>
        {phase !== "done" ? (
          <Animated.View
            style={sliderStyle}
            pointerEvents={confirmed ? "none" : "auto"}
            accessibilityElementsHidden={confirmed}
            importantForAccessibility={confirmed ? "no-hide-descendants" : "auto"}
          >
            <SlideToConfirm
              progress={progress}
              label={slideLabel}
              accessibilityLabel={`${slideLabel}, ${item.name}`}
              tone={tone}
              shimmer={!reduceMotion && !confirmed}
              onConfirm={handleConfirm}
            />
          </Animated.View>
        ) : null}
        {confirmed ? (
          <Animated.View className="absolute inset-0" style={buttonStyle}>
            <Button className="h-full rounded-full sm:h-full android:h-full" onPress={onDone}>
              <Text className="text-base font-bold">{t("Done")}</Text>
            </Button>
          </Animated.View>
        ) : null}
      </View>

      {phase === "celebrate" && !reduceMotion ? (
        <SliderDust clock={clock} tone={tone} inset={CONTENT_INSET} {...size} />
      ) : null}
    </View>
  );
}

const MAX_WAVE_LENGTH = 40;
const MAX_WAVE_WORD = 16;

/**
 * Whole words only: splitting letters breaks Arabic and Hindi shaping. A name that may not
 * fit two lines stays one piece, so the text itself can wrap and end in an ellipsis.
 */
function splitWords(text: string) {
  const words = text.trim().split(/\s+/);
  const fits =
    text.length <= MAX_WAVE_LENGTH && words.every((word) => word.length <= MAX_WAVE_WORD);
  return fits ? words : [text];
}

function WaveWord({
  index,
  clock,
  still,
  children,
}: {
  index: number;
  clock: SharedValue<number>;
  /** Reduced motion: only fade. */
  still: boolean;
  children: React.ReactNode;
}) {
  const style = useAnimatedStyle(() => {
    if (still) return { opacity: clock.value / CLOCK_MS, transform: [] };
    const start = WORDS_AT + Math.min(index, 8) * 45;
    const t = interpolate(clock.value, [start, start + 380], [0, 1], "clamp");
    const eased = Easing.out(Easing.back(1.6))(t);
    return {
      opacity: Math.min(1, t * 2),
      transform: [{ translateY: (1 - eased) * 20 }, { rotate: `${(1 - eased) * 9}deg` }],
    };
  });
  return (
    <Animated.View className="max-w-full" style={style}>
      {children}
    </Animated.View>
  );
}

const RIPPLE_BORDER: Record<SlideTone, string> = {
  brand: "border-brand",
  buy: "border-buy",
  default: "border-text",
  destructive: "border-destructive",
};

function Ripple({
  index,
  clock,
  tone,
  size,
}: {
  index: number;
  clock: SharedValue<number>;
  tone: SlideTone;
  size: number;
}) {
  const style = useAnimatedStyle(() => {
    const start = RIPPLE_AT + index * 120;
    const t = interpolate(clock.value, [start, start + 600], [0, 1], "clamp");
    return {
      opacity: t === 0 ? 0 : 0.35 * (1 - t),
      transform: [{ scale: 0.3 + 0.7 * Easing.out(Easing.quad)(t) }],
    };
  });
  return (
    <View className="absolute inset-0 items-center justify-center">
      <Animated.View
        className={`rounded-full border-[6px] ${RIPPLE_BORDER[tone]}`}
        style={[{ width: size, height: size }, style]}
      />
    </View>
  );
}
