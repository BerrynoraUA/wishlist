import {
  SecretSantaDrawRing,
  buildDrawRing,
} from "@/components/secret-santa/secret-santa-draw-ring";
import { SecretSantaPersonAvatar } from "@/components/secret-santa/secret-santa-person-avatar";
import { useAppBlurTarget } from "@/components/ui/app-blur-target";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { Text } from "@/components/ui/text";
import { WindowOverlay } from "@/components/ui/window-overlay";
import { hapticImpact, hapticSelection, hapticSuccess } from "@/lib/haptics";
import { getSecretSantaPersonName } from "@/lib/secret-santa";
import { useReducedMotion } from "@/lib/motion";
import type { SecretSantaPerson } from "@wishlist/backend/types/secret-santa";
import { BlurView } from "expo-blur";
import { useGT } from "gt-react-native";
import { Gift as GiftIcon } from "lucide-react-native";
import * as React from "react";
import { StyleSheet, View, useWindowDimensions } from "react-native";
import Animated, {
  Easing,
  type SharedValue,
  useAnimatedProps,
  useAnimatedReaction,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";
import Svg, { Circle, Defs, Path, RadialGradient, Stop } from "react-native-svg";

const AnimatedBlurView = Animated.createAnimatedComponent(BlurView);
const BLUR_INTENSITY = 70;

/** Timeline, in ms from mount. */
const SPIN_MS = 2700;
const SETTLE_MS = 380;
const POP_AT = SPIN_MS + SETTLE_MS + 60;
/** The winning coin turns edge-on for this long, then the card opens out of its edge. */
const LIFT_MS = 460;
const CARD_AT = POP_AT + LIFT_MS;
const TITLE_AT = CARD_AT + 200;
const BUTTON_AT = CARD_AT + 750;
const RAIN_AT = POP_AT + 900;
const BURST_END = POP_AT + 4200;
const RAIN_END = RAIN_AT + 6700;
const CLOSE_MS = 220;

const SPIN_TURNS = 2;
const COIN_SIZE = 92;
/** Ticks closer together than this blur into a buzz. */
const MIN_TICK_GAP_MS = 60;
const STAGE_HEIGHT = 220;
const CONFETTI_COLORS = [
  "#FF4D8D",
  "#FFC83D",
  "#7C5CFF",
  "#2DD4BF",
  "#60A5FA",
  "#FB7185",
  "#FFFFFF",
  "#A3E635",
];
const GOLD = "#FFD166";

type Particle = {
  x0: number;
  y0: number;
  vx: number;
  vy: number;
  drag: number;
  gravity: number;
  delay: number;
  life: number;
  width: number;
  height: number;
  radius: number;
  color: string;
  rotation: number;
  spin: number;
  flip: number;
  swayAmp: number;
  swayFreq: number;
  phase: number;
};

function random(min: number, max: number) {
  return min + Math.random() * (max - min);
}

function pick<T>(values: readonly T[]) {
  return values[Math.floor(Math.random() * values.length)]!;
}

function particleShape() {
  const kind = Math.random();
  if (kind < 0.5) {
    const width = random(7, 11);
    return { width, height: width * random(1.3, 1.8), radius: 2 };
  }
  if (kind < 0.75) {
    const size = random(7, 10);
    return { width: size, height: size, radius: size / 2 };
  }
  return { width: random(3.5, 5), height: random(20, 28), radius: 2 };
}

function makeParticle(
  overrides: Pick<Particle, "x0" | "y0" | "vx" | "vy" | "delay"> & Partial<Particle>,
): Particle {
  return {
    ...particleShape(),
    drag: random(1.4, 2.2),
    gravity: random(850, 1100),
    life: random(2600, 3600),
    color: pick(CONFETTI_COLORS),
    rotation: random(0, 360),
    spin: random(-540, 540),
    flip: random(360, 900),
    swayAmp: random(4, 14),
    swayFreq: random(3, 7),
    phase: random(0, Math.PI * 2),
    ...overrides,
  };
}

/**
 * Three waves: a burst out of the winning coin, two cannons from the bottom corners, and a slow
 * shower from the top that keeps the screen festive while the match card is read.
 */
function buildConfetti(width: number, height: number, originY: number): Particle[] {
  const particles: Particle[] = [];

  for (let index = 0; index < 44; index += 1) {
    const angle = -Math.PI / 2 + (Math.random() - 0.5) * Math.PI * 1.7;
    const speed = random(450, 1150);
    particles.push(
      makeParticle({
        x0: width / 2,
        y0: originY,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        delay: POP_AT + random(0, 60),
      }),
    );
  }

  for (const side of [-1, 1]) {
    for (let index = 0; index < 26; index += 1) {
      const angle = -Math.PI / 2 - side * random(0.2, 0.7);
      const speed = random(1300, 2050);
      particles.push(
        makeParticle({
          x0: side < 0 ? 0 : width,
          y0: height + 10,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          gravity: random(1000, 1250),
          life: random(3000, 3800),
          delay: POP_AT + 120 + random(0, 220),
        }),
      );
    }
  }

  for (let index = 0; index < 32; index += 1) {
    particles.push(
      makeParticle({
        x0: random(0, width),
        y0: -30,
        vx: random(-40, 40),
        vy: random(60, 180),
        drag: 0.7,
        gravity: random(180, 260),
        life: random(4200, 5000),
        swayAmp: random(20, 45),
        swayFreq: random(1.5, 3),
        delay: RAIN_AT + random(0, 1600),
      }),
    );
  }

  return particles;
}

function ConfettiPiece({ particle, clock }: { particle: Particle; clock: SharedValue<number> }) {
  const style = useAnimatedStyle(() => {
    const elapsed = clock.value - particle.delay;
    if (elapsed <= 0 || elapsed >= particle.life) return { opacity: 0 };

    // Linear air drag: the piece shoots out fast, slows down and settles into a terminal
    // fall speed instead of accelerating forever.
    const t = elapsed / 1000;
    const k = particle.drag;
    const decay = (1 - Math.exp(-k * t)) / k;
    const terminal = particle.gravity / k;
    const x =
      particle.vx * decay + particle.swayAmp * Math.sin(t * particle.swayFreq + particle.phase);
    const y = terminal * t + (particle.vy - terminal) * decay;
    const lifeProgress = elapsed / particle.life;

    return {
      opacity: lifeProgress > 0.75 ? (1 - lifeProgress) / 0.25 : 1,
      transform: [
        { translateX: x },
        { translateY: y },
        { rotate: `${particle.rotation + particle.spin * t}deg` },
        // Tumbles by squashing: iOS depth-sorts a real `rotateX` against the flat layers
        // around it and slices them up.
        { scaleY: Math.cos((particle.flip * t * Math.PI) / 180) },
      ],
    };
  });

  return (
    <Animated.View
      pointerEvents="none"
      style={[
        {
          position: "absolute",
          left: particle.x0 - particle.width / 2,
          top: particle.y0 - particle.height / 2,
          width: particle.width,
          height: particle.height,
          borderRadius: particle.radius,
          backgroundColor: particle.color,
        },
        style,
      ]}
    />
  );
}

function LightRays({ size }: { size: number }) {
  const center = size / 2;
  const rays = 14;
  const halfWidth = (Math.PI / rays) * 0.45;
  const paths = Array.from({ length: rays }, (_, index) => {
    const angle = (index / rays) * Math.PI * 2;
    const x1 = center + Math.cos(angle - halfWidth) * center;
    const y1 = center + Math.sin(angle - halfWidth) * center;
    const x2 = center + Math.cos(angle + halfWidth) * center;
    const y2 = center + Math.sin(angle + halfWidth) * center;
    return `M${center} ${center} L${x1} ${y1} L${x2} ${y2} Z`;
  });

  return (
    <Svg width={size} height={size}>
      <Defs>
        <RadialGradient id="ray" cx="50%" cy="50%" r="50%">
          <Stop offset="0" stopColor={GOLD} stopOpacity={0.55} />
          <Stop offset="0.6" stopColor={GOLD} stopOpacity={0.12} />
          <Stop offset="1" stopColor={GOLD} stopOpacity={0} />
        </RadialGradient>
        <RadialGradient id="glow" cx="50%" cy="50%" r="50%">
          <Stop offset="0" stopColor="#FFF4D6" stopOpacity={0.55} />
          <Stop offset="1" stopColor={GOLD} stopOpacity={0} />
        </RadialGradient>
      </Defs>
      {paths.map((d) => (
        <Path key={d} d={d} fill="url(#ray)" />
      ))}
      <Circle cx={center} cy={center} r={center * 0.45} fill="url(#glow)" />
    </Svg>
  );
}

/**
 * Full-screen draw played once names are drawn: everyone's coin whirls around a ring that
 * brakes, tick by tick, on the viewer's match. That coin flips up out of the ring, the rest
 * scatter in confetti, and it turns over into the match card.
 */
export function SecretSantaLaunchCelebration({
  participants,
  receiver,
  onReveal,
  onClose,
}: {
  participants: SecretSantaPerson[];
  receiver?: SecretSantaPerson | null;
  /** The match is on screen from here on. */
  onReveal: () => void;
  onClose: () => void;
}) {
  const t = useGT();
  const reduceMotion = useReducedMotion();
  const blurTarget = useAppBlurTarget();
  const { width, height } = useWindowDimensions();
  const stageTop = Math.round(height * 0.2);
  const stageCenterY = stageTop + STAGE_HEIGHT / 2;
  const particles = React.useMemo(
    () => buildConfetti(width, height, stageCenterY),
    [stageCenterY, height, width],
  );
  const raysSize = Math.max(width, height) * 1.1;

  const ringPeople = React.useMemo(
    () => buildDrawRing(participants, receiver),
    [participants, receiver],
  );
  const step = (Math.PI * 2) / ringPeople.length;

  // Separate clocks that only run while their pieces are in the air: every piece does its
  // work on each tick, and at 120 Hz the spin has no frame time to spare for idle confetti.
  const burstClock = useSharedValue(0);
  const rainClock = useSharedValue(0);
  const root = useSharedValue(0);
  const spin = useSharedValue(-SPIN_TURNS * Math.PI * 2);
  const ring = useSharedValue(0);
  const scatter = useSharedValue(0);
  const lift = useSharedValue(0);
  const flash = useSharedValue(0);
  const rays = useSharedValue(0);
  const raysRotate = useSharedValue(0);
  const title = useSharedValue(0);
  const subtitle = useSharedValue(0);
  const card = useSharedValue(0);
  const button = useSharedValue(0);
  const [closing, setClosing] = React.useState(false);
  const [interactive, setInteractive] = React.useState(false);

  React.useEffect(() => {
    const ease = Easing.out(Easing.cubic);
    root.value = withTiming(1, { duration: 300 });
    burstClock.value = withDelay(
      POP_AT,
      withSequence(
        withTiming(POP_AT, { duration: 0 }),
        withTiming(BURST_END, { duration: BURST_END - POP_AT, easing: Easing.linear }),
      ),
    );
    rainClock.value = withDelay(
      RAIN_AT,
      withSequence(
        withTiming(RAIN_AT, { duration: 0 }),
        withTiming(RAIN_END, { duration: RAIN_END - RAIN_AT, easing: Easing.linear }),
      ),
    );

    ring.value = withSpring(1, { damping: 14, stiffness: 120 });
    // Overshoots the match by a hair and drops back, like a prize wheel settling on its peg.
    spin.value = withSequence(
      withTiming(Math.min(step * 0.22, 0.09), {
        duration: SPIN_MS,
        easing: Easing.bezier(0.25, 0.5, 0.4, 1),
      }),
      withTiming(0, { duration: SETTLE_MS, easing: Easing.inOut(Easing.quad) }),
    );
    scatter.value = withDelay(POP_AT, withTiming(1, { duration: LIFT_MS, easing: ease }));
    lift.value = withDelay(
      POP_AT,
      withTiming(1, { duration: LIFT_MS, easing: Easing.in(Easing.quad) }),
    );

    flash.value = withDelay(
      POP_AT,
      withTiming(1, { duration: 650, easing: Easing.out(Easing.quad) }),
    );
    rays.value = withDelay(POP_AT, withTiming(1, { duration: 500 }));
    raysRotate.value = withDelay(
      POP_AT,
      withRepeat(withTiming(360, { duration: 24000, easing: Easing.linear }), -1, false),
    );

    title.value = withDelay(TITLE_AT, withTiming(1, { duration: 520, easing: ease }));
    subtitle.value = withDelay(TITLE_AT + 140, withTiming(1, { duration: 520, easing: ease }));
    card.value = withDelay(CARD_AT, withTiming(1, { duration: 520, easing: ease }));
    button.value = withDelay(BUTTON_AT, withTiming(1, { duration: 400, easing: ease }));

    // With reduced motion Reanimated skips the delays, so everything is on screen at once.
    const revealAt = reduceMotion ? 0 : POP_AT;
    const interactiveAt = reduceMotion ? 0 : BUTTON_AT;
    const timers = [
      reduceMotion ? undefined : setTimeout(hapticImpact, SPIN_MS + SETTLE_MS),
      setTimeout(() => {
        hapticSuccess();
        onReveal();
      }, revealAt),
      setTimeout(() => setInteractive(true), interactiveAt),
    ];

    return () => timers.forEach(clearTimeout);
    // Plays once per mount; the shared values are stable refs.
  }, []);

  const lastTickAt = React.useRef(0);
  function tick() {
    const now = Date.now();
    if (reduceMotion || now - lastTickAt.current < MIN_TICK_GAP_MS) return;
    lastTickAt.current = now;
    hapticSelection();
  }
  useAnimatedReaction(
    () => Math.floor(spin.value / step + 0.5),
    (current, previous) => {
      if (previous !== null && current !== previous) scheduleOnRN(tick);
    },
  );

  function handleClose() {
    if (closing) return;
    setClosing(true);
    root.value = withTiming(0, { duration: CLOSE_MS });
    setTimeout(onClose, CLOSE_MS);
  }

  const rootStyle = useAnimatedStyle(() => ({ opacity: root.value }));
  const blurProps = useAnimatedProps(() => ({ intensity: root.value * BLUR_INTENSITY }));
  const ringStyle = useAnimatedStyle(() => ({
    opacity: lift.value === 1 ? 0 : Math.min(ring.value * 1.5, 1),
    transform: [{ scale: 0.4 + ring.value * 0.6 }],
  }));
  const flashStyle = useAnimatedStyle(() => ({
    opacity: flash.value === 0 ? 0 : 0.9 * (1 - flash.value),
    transform: [{ scale: 0.2 + flash.value * 7 }],
  }));
  const raysStyle = useAnimatedStyle(() => ({
    opacity: rays.value,
    transform: [{ rotate: `${raysRotate.value}deg` }, { scale: 0.6 + rays.value * 0.4 }],
  }));
  const titleStyle = useAnimatedStyle(() => ({
    opacity: title.value,
    transform: [{ translateY: (1 - title.value) * 12 }],
  }));
  const subtitleStyle = useAnimatedStyle(() => ({
    opacity: subtitle.value,
    transform: [{ translateY: (1 - subtitle.value) * 12 }],
  }));
  const cardStyle = useAnimatedStyle(() => ({
    opacity: Math.min(card.value * 2, 1),
    transform: [
      { scale: 0.7 + card.value * 0.3 },
      // Opens out of the coin's edge.
      { scaleX: Math.cos(((1 - card.value) * Math.PI) / 2) },
    ],
  }));
  const buttonStyle = useAnimatedStyle(() => ({
    opacity: button.value,
    transform: [{ translateY: (1 - button.value) * 16 }],
  }));

  return (
    <WindowOverlay onRequestClose={handleClose}>
      {/* Outside the fading root: iOS drops the blur while a parent is translucent. */}
      <AnimatedBlurView
        blurTarget={blurTarget ?? undefined}
        blurMethod="dimezisBlurView"
        blurReductionFactor={1.8}
        tint="dark"
        animatedProps={blurProps}
        style={StyleSheet.absoluteFill}
      />
      <Animated.View style={[StyleSheet.absoluteFill, rootStyle]}>
        <View className="absolute inset-0 bg-black/35" />

        <Animated.View
          pointerEvents="none"
          style={[
            {
              position: "absolute",
              left: width / 2 - raysSize / 2,
              top: stageCenterY - raysSize / 2,
            },
            raysStyle,
          ]}
        >
          <LightRays size={raysSize} />
        </Animated.View>

        <View
          style={{ position: "absolute", top: stageTop, left: 0, right: 0, alignItems: "center" }}
        >
          <View
            style={{
              height: STAGE_HEIGHT,
              width: "100%",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Animated.View
              pointerEvents="none"
              style={[
                {
                  position: "absolute",
                  width: 80,
                  height: 80,
                  borderRadius: 40,
                  backgroundColor: "#FFF7E0",
                },
                flashStyle,
              ]}
            />
            <Animated.View pointerEvents="none" style={[{ position: "absolute" }, ringStyle]}>
              <SecretSantaDrawRing
                people={ringPeople}
                spin={spin}
                size={COIN_SIZE}
                maxRadius={Math.min(width * 0.36, 170)}
                scatter={scatter}
                lift={receiver ? lift : undefined}
              />
            </Animated.View>

            <Animated.View style={cardStyle}>
              <View className="w-64 items-center gap-2 rounded-3xl border border-white/20 bg-card-bg px-5 py-6 shadow-lg">
                {receiver ? (
                  <>
                    <Text className="text-xs font-extrabold uppercase tracking-widest text-brand">
                      {t("Your Secret Santa match")}
                    </Text>
                    <View className="rounded-full border-4 border-brand-lighter">
                      <SecretSantaPersonAvatar person={receiver} sizeClassName="size-20" />
                    </View>
                    <Text
                      className="text-center text-xl font-extrabold text-text"
                      numberOfLines={2}
                    >
                      {getSecretSantaPersonName(receiver, t)}
                    </Text>
                    {receiver.nickname ? (
                      <Text className="text-sm text-text-muted" numberOfLines={1}>
                        @{receiver.nickname}
                      </Text>
                    ) : null}
                  </>
                ) : (
                  <>
                    <Icon as={GiftIcon} className="size-12 text-brand" />
                    <Text className="text-center text-base font-extrabold text-text">
                      {t("Matches are ready.")}
                    </Text>
                  </>
                )}
              </View>
            </Animated.View>
          </View>

          <View className="mt-8 items-center gap-2 px-8">
            <Animated.View style={titleStyle}>
              <Text className="text-center text-3xl font-extrabold text-white">
                {t("Names are drawn!")}
              </Text>
            </Animated.View>
            <Animated.View style={subtitleStyle}>
              <Text className="text-center text-base text-white/80">
                {receiver
                  ? t("Time to find the perfect gift.")
                  : t("Everyone got their Secret Santa match.")}
              </Text>
            </Animated.View>
          </View>

          <Animated.View
            className="mt-8 w-full px-8"
            pointerEvents={interactive ? "auto" : "none"}
            style={buttonStyle}
          >
            <Button size="lg" className="h-12 rounded-full" onPress={handleClose}>
              <Text className="text-base font-extrabold">{t("Let's go!")}</Text>
            </Button>
          </Animated.View>
        </View>

        {!reduceMotion
          ? particles.map((particle, index) => (
              <ConfettiPiece
                key={index}
                particle={particle}
                clock={particle.delay < RAIN_AT ? burstClock : rainClock}
              />
            ))
          : null}
      </Animated.View>
    </WindowOverlay>
  );
}
