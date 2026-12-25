import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { getSecretSantaPersonName } from "@/lib/secret-santa";
import { useReducedMotion } from "@/lib/motion";
import type { SecretSantaPerson } from "@wishlist/backend/types/secret-santa";
import { useGT } from "gt-react-native";
import { StyleSheet, View } from "react-native";
import Animated, {
  type SharedValue,
  useAnimatedStyle,
  useFrameCallback,
  useSharedValue,
} from "react-native-reanimated";

const TURN = Math.PI * 2;
const MAX_COINS = 16;
/** Vertical squash of the orbit: how far above the ring the camera sits. */
const TILT = 0.17;
const BACK_SCALE = 0.62;
/** How see-through the farthest coin gets, so it recedes into whatever is behind it. */
const BACK_FADE = 0.55;

/** Idle ring speeds in radians per second. */
const IDLE_SPEED = 0.45;
const DRAWING_SPEED = 5;

const RIMS = ["#DB2777", "#7C5CFF", "#0D9488", "#F59E0B", "#3B82F6", "#E11D48"] as const;

/** The first person is the one facing the viewer when the ring's spin is 0. */
export function buildDrawRing(people: SecretSantaPerson[], receiver?: SecretSantaPerson | null) {
  const others = people.filter((person) => person.id !== receiver?.id);
  return (receiver ? [receiver, ...others] : others).slice(0, MAX_COINS);
}

/** Fewer people make a tighter ring, so the coins stay neighbours instead of drifting apart. */
function ringRadius(count: number, size: number, maxRadius: number) {
  return Math.min(Math.max((count * size * 1.2) / TURN, size * 0.8), maxRadius);
}

function CoinFace({ person }: { person: SecretSantaPerson }) {
  const t = useGT();

  return (
    <Avatar className="size-full" alt={getSecretSantaPersonName(person, t)}>
      {person.avatar_url ? <AvatarImage source={{ uri: person.avatar_url }} /> : null}
      <AvatarFallback className="bg-brand-lighter" initialsClassName="text-xl text-brand" />
    </Avatar>
  );
}

function RingCoin({
  person,
  rim,
  angle,
  size,
  radius,
  spin,
  scatter,
  lift,
}: {
  person: SecretSantaPerson;
  rim: string;
  angle: number;
  size: number;
  radius: number;
  spin: SharedValue<number>;
  /** 0 on the orbit, 1 flung outwards and gone. */
  scatter: SharedValue<number>;
  /** 0 on the orbit, 1 raised to the ring's centre and turned edge-on. */
  lift: SharedValue<number>;
}) {
  const thickness = size * 0.09;

  // Each coin is turned a little further than its neighbour, so the ring fans from full
  // face to edge-on, and coins turn faster than they travel, so that fan keeps moving.
  function turn() {
    "worklet";
    return angle + 2 * spin.value + lift.value * Math.PI * 2.5;
  }

  const orbitStyle = useAnimatedStyle(() => {
    const theta = angle + spin.value;
    const z = Math.cos(theta);
    const depth = (z + 1) / 2;
    const orbit = radius * (1 + scatter.value * 0.7);
    const scale = BACK_SCALE + (1 - BACK_SCALE) * depth;

    return {
      // Coarse steps: every change makes the native side re-sort the coins.
      zIndex: Math.round(depth * 20),
      opacity: (1 - (1 - depth) * BACK_FADE) * (1 - scatter.value),
      transform: [
        { translateX: Math.sin(theta) * orbit },
        { translateY: z * orbit * TILT * (1 - lift.value) },
        { scale: scale * (1 + lift.value * 0.45) * (1 - scatter.value * 0.4) },
      ],
    };
  });

  // The rim is a slab between two discs. `translateX` precedes `scaleX` so the discs
  // slide by the full thickness however narrow they get.
  const slabStyle = useAnimatedStyle(() => ({
    transform: [{ scaleX: Math.max(Math.abs(Math.sin(turn())), 0.01) }],
  }));
  const backStyle = useAnimatedStyle(() => {
    const cos = Math.cos(turn());
    const offset = (Math.sin(turn()) * Math.sign(cos) * thickness) / 2;
    return { transform: [{ translateX: -offset }, { scaleX: Math.max(Math.abs(cos), 0.01) }] };
  });
  const faceStyle = useAnimatedStyle(() => {
    const cos = Math.cos(turn());
    const offset = (Math.sin(turn()) * Math.sign(cos) * thickness) / 2;
    return { transform: [{ translateX: offset }, { scaleX: Math.max(Math.abs(cos), 0.01) }] };
  });
  const disc = { borderRadius: size, overflow: "hidden" } as const;

  return (
    <Animated.View
      // Fades the coin as one piece; Android would otherwise show the rim through the face.
      needsOffscreenAlphaCompositing
      style={[{ position: "absolute", width: size, height: size }, orbitStyle]}
    >
      <Animated.View style={[StyleSheet.absoluteFill, disc, { backgroundColor: rim }, backStyle]} />
      <Animated.View
        style={[
          {
            position: "absolute",
            top: 0,
            bottom: 0,
            left: (size - thickness) / 2,
            width: thickness,
            backgroundColor: rim,
          },
          slabStyle,
        ]}
      />
      <Animated.View style={[StyleSheet.absoluteFill, disc, { backgroundColor: rim }, faceStyle]}>
        <View className="flex-1 bg-brand-lighter" style={[disc, { margin: size * 0.04 }]}>
          <CoinFace person={person} />
        </View>
      </Animated.View>
    </Animated.View>
  );
}

/**
 * Everyone in the draw as thick avatar coins circling on a tilted orbit. `spin` is the ring's
 * rotation in radians and is owned by the caller; at any whole turn the first coin is at
 * the front, facing the viewer.
 */
export function SecretSantaDrawRing({
  people,
  spin,
  size,
  maxRadius,
  scatter,
  lift,
}: {
  people: SecretSantaPerson[];
  spin: SharedValue<number>;
  size: number;
  maxRadius: number;
  scatter?: SharedValue<number>;
  /** Raises the first coin instead of scattering it with the rest. */
  lift?: SharedValue<number>;
}) {
  const still = useSharedValue(0);
  const radius = ringRadius(people.length, size, maxRadius);

  return (
    <View
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{
        width: radius * 2 + size,
        height: size + radius * TILT * 2,
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      {people.map((person, index) => {
        const lifted = index === 0 ? lift : undefined;
        return (
          <RingCoin
            key={person.id}
            person={person}
            rim={RIMS[index % RIMS.length]!}
            angle={(index / people.length) * TURN}
            size={size}
            radius={radius}
            spin={spin}
            scatter={lifted ? still : (scatter ?? still)}
            lift={lifted ?? still}
          />
        );
      })}
    </View>
  );
}

/** The people in the draw idling on the ring, winding up while the draw runs. */
export function SecretSantaIdleDrawRing({
  people,
  drawing = false,
  paused = false,
}: {
  people: SecretSantaPerson[];
  drawing?: boolean;
  /** Holds still, for when something covers the ring. */
  paused?: boolean;
}) {
  const reduceMotion = useReducedMotion();
  const spin = useSharedValue(0);
  const targetSpeed = reduceMotion ? 0 : drawing ? DRAWING_SPEED : IDLE_SPEED;
  const speed = useSharedValue(targetSpeed);

  useFrameCallback(({ timeSincePreviousFrame }) => {
    if (paused) return;
    const seconds = Math.min(timeSincePreviousFrame ?? 0, 64) / 1000;
    speed.value += (targetSpeed - speed.value) * (1 - Math.exp(-3 * seconds));
    spin.value += speed.value * seconds;
  });

  return (
    <View className="items-center py-2">
      <SecretSantaDrawRing people={buildDrawRing(people)} spin={spin} size={64} maxRadius={112} />
    </View>
  );
}
