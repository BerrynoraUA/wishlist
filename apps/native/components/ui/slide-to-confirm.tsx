import { Icon } from "@/components/ui/icon";
import {
  COMMIT_AT,
  dustPath,
  makeGrains,
  DUST_MS,
  shouldCommitSlide,
  SLIDER_HEIGHT,
  SLIDER_INSET,
  SLIDER_THUMB,
} from "@/components/ui/slide-motion";
import { Text } from "@/components/ui/text";
import { hapticSelection, hapticThreshold } from "@/lib/haptics";
import { cn } from "@/lib/utils";
import { ChevronsLeft, ChevronsRight } from "lucide-react-native";
import * as React from "react";
import { I18nManager, Platform, View } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, {
  cancelAnimation,
  Easing,
  interpolate,
  runOnJS,
  type SharedValue,
  useAnimatedProps,
  useAnimatedStyle,
  useDerivedValue,
  useSharedValue,
  withRepeat,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import Svg, { Path } from "react-native-svg";
import { useCSSVariable } from "uniwind";

const AnimatedPath = Animated.createAnimatedComponent(Path);

const TONES = {
  brand: {
    thumb: "bg-brand",
    track: "bg-brand-button",
    border: "border-brand-button-border",
    fill: "bg-brand/20",
    text: "text-brand-button-foreground",
    color: "--color-brand",
    glint: { text: "text-brand", opacity: 0.35 },
  },
  buy: {
    thumb: "bg-buy",
    track: "bg-buy-fill",
    border: "border-buy-button-border",
    fill: "bg-buy/20",
    text: "text-buy-button-foreground",
    color: "--color-buy",
    glint: { text: "text-buy", opacity: 0.35 },
  },
  default: {
    thumb: "bg-text",
    track: "bg-bg-muted",
    border: "border-transparent",
    fill: "bg-text/15",
    text: "text-text",
    color: "--color-text",
    glint: { text: "text-bg-muted", opacity: 0.13 },
  },
  destructive: {
    thumb: "bg-destructive",
    track: "bg-bg-subtle",
    border: "border-border-light",
    fill: "bg-destructive/15",
    text: "text-destructive",
    color: "--color-destructive",
    glint: { text: "text-text", opacity: 0.2 },
  },
} as const;

export type SlideTone = keyof typeof TONES;

/** Translations and velocities are physical, so they need flipping when the track is. */
function slideDirection(reversed: boolean) {
  return reversed === I18nManager.isRTL ? 1 : -1;
}
const SNAP_BACK = { damping: 22, stiffness: 180, mass: 0.9 };
/** Stacked and centred, so the glint is strongest in the middle. */
const GLINT_WIDTHS = [90, 60, 30];
const LABEL_INSET = SLIDER_THUMB + 12;
const DRAG_SLOP = 6;

/**
 * Drag the thumb to the end to confirm. `progress` (0 to 1) follows the finger on the UI
 * thread, so the caller can drive its own drawing with it. Nothing commits before the finger
 * lifts, which leaves room to slide back. `reversed` starts the thumb at the end of the track
 * and drags it to the start.
 *
 * Inside a native bottom sheet it must sit in a `GestureHandlerRootView`.
 */
export function SlideToConfirm({
  progress,
  label,
  accessibilityLabel,
  tone,
  reversed,
  shimmer,
  onConfirm,
}: {
  progress: SharedValue<number>;
  label: string;
  accessibilityLabel: string;
  tone: SlideTone;
  reversed: boolean;
  shimmer: boolean;
  /** Called once, when the thumb has travelled the whole track. */
  onConfirm: () => void;
}) {
  const colors = TONES[tone];
  const direction = slideDirection(reversed);
  const width = useSharedValue(0);
  const [measuredWidth, setMeasuredWidth] = React.useState(0);
  const start = useSharedValue(0);
  const gain = useSharedValue(1);
  const touched = useSharedValue(0);
  const committed = useSharedValue(false);
  const ready = useSharedValue(false);
  const sweep = useSharedValue(0);

  React.useEffect(() => {
    sweep.value = shimmer
      ? withRepeat(withTiming(1, { duration: 2400, easing: Easing.linear }), -1)
      : 0;
  }, [shimmer, sweep]);

  function travel() {
    "worklet";
    return Math.max(1, width.value - SLIDER_THUMB - SLIDER_INSET * 2);
  }

  function commit(velocity: number) {
    "worklet";
    if (committed.value) return;
    committed.value = true;
    const remaining = ((1 - progress.value) * travel()) / Math.max(velocity, 900);
    progress.value = withTiming(
      1,
      {
        duration: interpolate(remaining, [0, 0.22], [90, 220], "clamp"),
        easing: Easing.out(Easing.quad),
      },
      (finished) => {
        if (finished) runOnJS(onConfirm)();
      },
    );
  }

  const pan = Gesture.Pan()
    .activeOffsetX([-DRAG_SLOP, DRAG_SLOP])
    .failOffsetY([-14, 14])
    .onBegin(() => {
      touched.value = withTiming(1, { duration: 120 });
    })
    .onStart((event) => {
      if (committed.value) return;
      const thumb = progress.value * travel();
      const slop = Math.min(DRAG_SLOP, Math.max(-DRAG_SLOP, event.translationX));
      start.value = thumb - slop * direction;
      // iOS reports a fast touch late, up to 30 points along. The thumb makes up for that on the
      // way, so it reaches the end when the finger does.
      const touchedAt = event.x - event.translationX;
      const lead =
        (direction < 0 ? width.value - touchedAt : touchedAt) - SLIDER_HEIGHT / 2 - thumb;
      const maxLead = SLIDER_THUMB / 2;
      gain.value = 1 + Math.min(maxLead, Math.max(-maxLead, lead)) / travel();
      ready.value = progress.value >= COMMIT_AT;
      cancelAnimation(progress);
    })
    .onUpdate((event) => {
      if (committed.value) return;
      const x = start.value + event.translationX * direction * gain.value;
      progress.value = Math.min(1, Math.max(0, x / travel()));
      if (progress.value >= COMMIT_AT !== ready.value) {
        ready.value = !ready.value;
        runOnJS(ready.value ? hapticThreshold : hapticSelection)();
      }
    })
    .onEnd((event, success) => {
      if (committed.value) return;
      const velocity = event.velocityX * direction;
      if (success && shouldCommitSlide(progress.value, velocity)) {
        commit(velocity);
      } else {
        progress.value = withSpring(0, { ...SNAP_BACK, velocity: velocity / travel() });
      }
    })
    .onFinalize(() => {
      touched.value = withTiming(0, { duration: 180 });
    });

  const thumbStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: direction * Math.max(0, progress.value) * travel() }],
  }));
  const ringStyle = useAnimatedStyle(() => ({
    opacity: touched.value,
    transform: [{ scale: 0.7 + touched.value * 0.3 }],
  }));
  const fillStyle = useAnimatedStyle(() => ({
    opacity: interpolate(progress.value, [0, 0.08], [0, 1], "clamp"),
    transform: [{ translateX: -direction * (1 - Math.max(0, progress.value)) * travel() }],
  }));
  const labelStyle = useAnimatedStyle(() => ({
    opacity: interpolate(
      progress.value * travel(),
      [0, LABEL_INSET - SLIDER_INSET],
      [1, 0],
      "clamp",
    ),
  }));

  return (
    <GestureDetector gesture={pan}>
      <View
        accessible
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel}
        // TalkBack activates through the action, VoiceOver through the tap.
        accessibilityActions={Platform.OS === "android" ? [{ name: "activate" }] : undefined}
        onAccessibilityAction={() => commit(0)}
        onAccessibilityTap={() => commit(0)}
        onLayout={(event) => {
          const nextWidth = event.nativeEvent.layout.width;
          width.value = nextWidth;
          setMeasuredWidth(nextWidth);
        }}
        className={cn("justify-center overflow-hidden rounded-full", colors.track)}
        style={{ height: SLIDER_HEIGHT }}
      >
        <Animated.View
          className={cn("absolute inset-0 rounded-full", colors.fill)}
          style={fillStyle}
        />
        <View
          pointerEvents="none"
          className={cn("absolute inset-0 rounded-full border", colors.border)}
        />
        <Animated.View style={[{ paddingHorizontal: LABEL_INSET }, labelStyle]}>
          <Label text={label} className={colors.text} />
        </Animated.View>
        {shimmer && measuredWidth > 0
          ? GLINT_WIDTHS.map((size) => (
              <Glint
                key={size}
                size={size}
                sweep={sweep}
                progress={progress}
                trackWidth={measuredWidth}
                reversed={reversed}
              >
                <Label text={label} className={colors.glint.text} opacity={colors.glint.opacity} />
              </Glint>
            ))
          : null}
        <Animated.View
          className={cn("absolute items-center justify-center rounded-full", colors.thumb)}
          style={[
            { width: SLIDER_THUMB, height: SLIDER_THUMB },
            reversed ? { end: SLIDER_INSET } : { start: SLIDER_INSET },
            thumbStyle,
          ]}
        >
          <Animated.View
            className="absolute inset-1.5 rounded-full border border-bg-elevated/60"
            style={ringStyle}
          />
          <Icon as={reversed ? ChevronsLeft : ChevronsRight} className="size-5 text-bg-elevated" />
        </Animated.View>
      </View>
    </GestureDetector>
  );
}

function Label({
  text,
  className,
  opacity,
}: {
  text: string;
  className: string;
  opacity?: number;
}) {
  return (
    <Text
      numberOfLines={2}
      adjustsFontSizeToFit
      minimumFontScale={0.75}
      maxFontSizeMultiplier={1.3}
      className={cn("text-center text-base font-bold leading-5", className)}
      style={{ opacity }}
    >
      {text}
    </Text>
  );
}

/**
 * A window that travels along the track and shows `children`, a second label, in place over the
 * first. The letters under it must keep a contrast of 4.5:1 with the track.
 */
function Glint({
  size,
  sweep,
  progress,
  trackWidth,
  reversed,
  children,
}: {
  size: number;
  sweep: SharedValue<number>;
  progress: SharedValue<number>;
  trackWidth: number;
  reversed: boolean;
  children: React.ReactNode;
}) {
  const direction = slideDirection(reversed);
  const edge = reversed ? "end-0" : "start-0";
  // Behind the thumb, clear of the label, because the glint rests there between sweeps.
  const from = SLIDER_THUMB - (GLINT_WIDTHS[0] + size) / 2;
  const to = from + trackWidth;
  const offset = useDerivedValue(
    () =>
      progress.value > 0.02
        ? direction * from
        : direction * interpolate(sweep.value, [0.15, 0.75], [from, to], "clamp"),
    [direction, from, to],
  );
  const windowStyle = useAnimatedStyle(() => ({
    opacity: progress.value > 0.02 ? 0 : 1,
    transform: [{ translateX: offset.value }],
  }));
  const labelStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: -offset.value }],
  }));
  return (
    <Animated.View
      pointerEvents="none"
      className={cn("absolute inset-y-0 overflow-hidden", edge)}
      style={[{ width: size }, windowStyle]}
    >
      <Animated.View
        className={cn("absolute inset-y-0 justify-center", edge)}
        style={[{ width: trackWidth, paddingHorizontal: LABEL_INSET }, labelStyle]}
      >
        {children}
      </Animated.View>
    </Animated.View>
  );
}

const DUST_GRAINS = 140;
const DUST_STEP_MS = 1000 / 60;
const DUST_BUCKETS = [
  { size: 1.6, opacity: 0.9 },
  { size: 2, opacity: 0.7 },
  { size: 1.4, opacity: 0.6 },
  { size: 2.4, opacity: 0.4 },
  { size: 1.8, opacity: 0.3 },
];

/**
 * The slider breaking apart. Covers `width` by `height` with the track along the bottom edge,
 * `inset` from the sides. `clock` runs in milliseconds; mount it only while it does.
 */
export function SliderDust({
  clock,
  tone,
  reversed,
  width,
  height,
  inset,
}: {
  clock: SharedValue<number>;
  tone: SlideTone;
  reversed: boolean;
  width: number;
  height: number;
  inset: number;
}) {
  const color = useCSSVariable(TONES[tone].color);
  const track = React.useMemo(
    () => ({ left: inset, top: height - SLIDER_HEIGHT, width: width - inset * 2 }),
    [inset, height, width],
  );
  // Clamps to 0 at rest and after the dust finishes, and caps SVG path rebuilds at 60 Hz
  // so 120 Hz frames are not spent re-parsing 700 dust subpaths.
  const dustClock = useDerivedValue(() => {
    const t = clock.value;
    if (t <= 0 || t >= DUST_MS) return 0;
    return Math.min(DUST_MS, Math.ceil(t / DUST_STEP_MS) * DUST_STEP_MS);
  });
  if (typeof color !== "string") return null;
  return (
    <View pointerEvents="none" className="absolute inset-0">
      <Svg width={width} height={height}>
        {DUST_BUCKETS.map((bucket) => (
          <DustBucket
            key={bucket.size}
            clock={dustClock}
            color={color}
            track={track}
            reversed={reversed}
            {...bucket}
          />
        ))}
      </Svg>
    </View>
  );
}

function DustBucket({
  clock,
  color,
  track,
  reversed,
  size,
  opacity,
}: {
  clock: SharedValue<number>;
  color: string;
  track: { left: number; top: number; width: number };
  reversed: boolean;
  size: number;
  opacity: number;
}) {
  const direction = slideDirection(reversed);
  const [grains] = React.useState(() => makeGrains(DUST_GRAINS, track.width));
  const animatedProps = useAnimatedProps(() => {
    const elapsed = clock.value;
    if (elapsed <= 0) return { d: "M0 0", opacity: 0 };
    return {
      d: dustPath(grains, elapsed, track, direction < 0),
      opacity: opacity * interpolate(elapsed, [DUST_MS * 0.5, DUST_MS], [1, 0], "clamp"),
    };
  });
  return (
    <AnimatedPath
      animatedProps={animatedProps}
      stroke={color}
      strokeWidth={size}
      strokeLinecap="round"
    />
  );
}
