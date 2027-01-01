import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { HeroStatusBar } from "@/components/ui/hero-status-bar";
import { Icon } from "@/components/ui/icon";
import { StyledImage } from "@/components/ui/styled-image";
import { StyledPressable } from "@/components/ui/styled-pressable";
import { Text } from "@/components/ui/text";
import { hapticImpact } from "@/lib/haptics";
import { useHorizontalSafeArea } from "@/lib/layout";
import {
  AVATAR_SIZE,
  getIsland,
  islandContact,
  meltAvatar,
  meltPath,
  type Circle,
  type Island,
} from "@/lib/melting-avatar";
import { useReducedMotion } from "@/lib/motion";
import { useGT } from "gt-react-native";
import { Pencil } from "lucide-react-native";
import * as React from "react";
import { StyleSheet, useWindowDimensions, View } from "react-native";
import { Gesture } from "react-native-gesture-handler";
import Animated, {
  Extrapolation,
  interpolate,
  runOnJS,
  useAnimatedProps,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useDerivedValue,
  useSharedValue,
  withSpring,
  type SharedValue,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Svg, { Defs, LinearGradient, Path, type PathProps, Rect, Stop } from "react-native-svg";
import { useCSSVariable } from "uniwind";

const AnimatedPath = Animated.createAnimatedComponent(Path);

const AVATAR_TOP_GAP = 4;
const BADGE_SIZE = 30;
const NAME_TOP_GAP = 12;
const NAME_HEIGHT = 34;
const NICKNAME_HEIGHT = 20;
const HERO_BOTTOM_GAP = 24;

const DOCKED_NAME_TOP_GAP = 5;
const DOCKED_NAME_SCALE = 17 / 28;
const DOCKED_NAME_HEIGHT = NAME_HEIGHT * DOCKED_NAME_SCALE;
const FIELD_TOP_GAP = 8;
const DOCKED_BAR_HEIGHT = DOCKED_NAME_TOP_GAP + DOCKED_NAME_HEIGHT + HERO_BOTTOM_GAP;
/** The list can come to rest a fraction of a point short of fully docked. */
const MELTED = 0.99;
const DOCK_COLLAPSE = NAME_HEIGHT + NICKNAME_HEIGHT - DOCKED_NAME_HEIGHT;

const PHOTO_NAME_OVERLAP = 64;
const PHOTO_MAX_HEIGHT_RATIO = 0.6;

const PULL_TO_EXPAND = 56;
const SCROLL_TO_COLLAPSE = 12;
const EXPAND_SPRING = { duration: 450, dampingRatio: 0.9 };

type HeroLayout = {
  topInset: number;
  windowWidth: number;
  photoSize: number;
  avatar: Circle;
  island: Island | null;
  nameTop: number;
  dockDistance: number;
  /** How much of the top a focused field stays clear of once the name is docked. */
  dockedHeight: number;
  height: number;
  expandShift: number;
};

function useHeroLayout(): HeroLayout {
  const { width, height } = useWindowDimensions();
  const { top } = useSafeAreaInsets();
  const horizontal = useHorizontalSafeArea();
  const reduceMotion = useReducedMotion();

  return React.useMemo(() => {
    const photoSize = Math.min(width, height * PHOTO_MAX_HEIGHT_RATIO);
    const nameTop = top + AVATAR_TOP_GAP + AVATAR_SIZE + NAME_TOP_GAP;

    return {
      topInset: top,
      windowWidth: width,
      photoSize,
      avatar: {
        x: (width + horizontal.left - horizontal.right) / 2,
        y: top + AVATAR_TOP_GAP + AVATAR_SIZE / 2,
        radius: AVATAR_SIZE / 2,
      },
      island: reduceMotion ? null : getIsland({ windowWidth: width, topInset: top }),
      nameTop,
      dockDistance: nameTop - (top + DOCKED_NAME_TOP_GAP) + DOCK_COLLAPSE,
      dockedHeight: top + DOCKED_NAME_TOP_GAP + DOCKED_NAME_HEIGHT + FIELD_TOP_GAP,
      height: nameTop + NAME_HEIGHT + NICKNAME_HEIGHT + HERO_BOTTOM_GAP,
      expandShift: photoSize - PHOTO_NAME_OVERLAP - nameTop,
    };
  }, [height, horizontal.left, horizontal.right, reduceMotion, top, width]);
}

export function useSettingsHero({ hasPhoto }: { hasPhoto: boolean }) {
  const layout = useHeroLayout();
  const canExpand = hasPhoto && layout.photoSize === layout.windowWidth;
  const scrollY = useSharedValue(0);
  // Only a drag that begins at the top expands it. Scrolling back up does not, nor does
  // the bounce at the end of a fling.
  const pulling = useSharedValue(false);
  const expandTarget = useSharedValue(0);
  const expansion = useSharedValue(0);
  const [expanded, setExpanded] = React.useState(false);

  const setExpansion = React.useCallback(
    (next: boolean) => {
      "worklet";
      expandTarget.set(next ? 1 : 0);
      expansion.set(withSpring(next ? 1 : 0, EXPAND_SPRING));
      runOnJS(setExpanded)(next);
      runOnJS(hapticImpact)();
    },
    [expandTarget, expansion],
  );

  const onScroll = useAnimatedScrollHandler(
    {
      onBeginDrag: ({ contentOffset }) => {
        pulling.set(contentOffset.y <= 0);
      },
      onEndDrag: () => {
        pulling.set(false);
      },
      onScroll: ({ contentOffset }) => {
        scrollY.set(contentOffset.y);
        const isExpanded = expandTarget.get() === 1;

        if (!isExpanded && canExpand && pulling.get() && contentOffset.y < -PULL_TO_EXPAND) {
          setExpansion(true);
        } else if (isExpanded && contentOffset.y > SCROLL_TO_COLLAPSE) {
          setExpansion(false);
        }
      },
    },
    [canExpand, setExpansion],
  );

  // Android never scrolls past the top, so `onScroll` cannot see the pull there.
  const pullGesture = React.useMemo(
    () =>
      Gesture.Simultaneous(
        Gesture.Native(),
        Gesture.Pan()
          .enabled(process.env.EXPO_OS === "android" && canExpand)
          .activeOffsetY(10)
          .failOffsetX([-20, 20])
          .onBegin(() => {
            pulling.set(scrollY.get() <= 0);
          })
          .onUpdate(({ translationY }) => {
            // Pushing back up closes it in `onScroll` while the finger is still below its start.
            const atTop = scrollY.get() <= 0 && expandTarget.get() === 0;
            if (pulling.get() && atTop && translationY > PULL_TO_EXPAND) setExpansion(true);
          }),
      ),
    [canExpand, expandTarget, pulling, scrollY, setExpansion],
  );

  const contentStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: expansion.get() * layout.expandShift }],
  }));

  return {
    layout,
    scrollY,
    expansion,
    expanded,
    contentStyle,
    pullGesture,
    scrollProps: {
      onScroll,
      scrollEventThrottle: 1,
      snapToOffsets: [0, layout.dockDistance],
      snapToEnd: false,
    },
  };
}

type SettingsHeroState = ReturnType<typeof useSettingsHero>;

export function SettingsHeroTapArea({
  hero,
  onPress,
}: {
  hero: SettingsHeroState;
  onPress: () => void;
}) {
  const t = useGT();

  return (
    <StyledPressable
      accessibilityRole="button"
      accessibilityLabel={t("Profile")}
      onPress={onPress}
      className="absolute inset-x-0 top-0"
      style={{ height: hero.layout.height + (hero.expanded ? hero.layout.expandShift : 0) }}
    />
  );
}

export function SettingsHero({
  hero,
  avatarUrl,
  name,
  nickname,
}: {
  hero: SettingsHeroState;
  avatarUrl: string | null;
  name: string;
  nickname: string | null;
}) {
  const t = useGT();
  const { layout, scrollY, expansion } = hero;
  const { avatar, dockDistance, expandShift, island, nameTop, topInset } = layout;

  const progress = useDerivedValue(() =>
    interpolate(scrollY.get(), [0, dockDistance], [0, 1], Extrapolation.CLAMP),
  );

  const nameTranslateY = useDerivedValue(() => {
    const offset = expansion.get() * expandShift - scrollY.get() + progress.get() * DOCK_COLLAPSE;
    return Math.max(nameTop + offset, topInset + DOCKED_NAME_TOP_GAP);
  });

  const nameStyle = useAnimatedStyle(() => ({
    transform: [
      { translateY: nameTranslateY.get() },
      { scale: interpolate(progress.get(), [0, 1], [1, DOCKED_NAME_SCALE]) },
    ],
  }));

  const nicknameStyle = useAnimatedStyle(() => ({
    opacity: interpolate(progress.get(), [0.45, 0.8], [1, 0], Extrapolation.CLAMP),
  }));

  const badgeOpacity = useDerivedValue(
    () =>
      interpolate(progress.get(), [0, 0.08], [1, 0], Extrapolation.CLAMP) *
      interpolate(expansion.get(), [0, 0.15], [1, 0], Extrapolation.CLAMP),
  );
  const badgeTranslateY = useDerivedValue(() =>
    badgeOpacity.get() > 0 ? -scrollY.get() : -dockDistance * 0.08,
  );
  const badgeStyle = useAnimatedStyle(() => ({
    opacity: badgeOpacity.get(),
    transform: [{ translateY: badgeTranslateY.get() }],
  }));

  const barStyle = useAnimatedStyle(() => ({
    opacity: interpolate(progress.get(), [0.8, 1], [0, 1], Extrapolation.CLAMP),
  }));

  return (
    <View pointerEvents="none" className="absolute inset-0 overflow-hidden">
      <HeroStatusBar active={hero.expanded} />
      <Animated.View
        className="absolute inset-x-0 top-0 bg-linear-to-b from-bg from-75% to-bg/0"
        style={[{ height: topInset + DOCKED_BAR_HEIGHT }, barStyle]}
      />
      {island ? (
        <MeltLiquid
          avatar={avatar}
          expansion={expansion}
          island={island}
          progress={progress}
          topInset={topInset}
        />
      ) : null}
      <HeroPhoto
        avatarUrl={avatarUrl}
        expansion={expansion}
        layout={layout}
        name={name}
        progress={progress}
        scrollY={scrollY}
      />
      <Animated.View
        className="absolute items-center justify-center rounded-full border-2 border-bg bg-primary"
        style={[
          {
            width: BADGE_SIZE,
            height: BADGE_SIZE,
            left: avatar.x + avatar.radius * Math.SQRT1_2 - BADGE_SIZE / 2,
            top: avatar.y + avatar.radius * Math.SQRT1_2 - BADGE_SIZE / 2,
          },
          badgeStyle,
        ]}
      >
        <Icon as={Pencil} className="size-3.5 text-primary-foreground" />
      </Animated.View>
      <Animated.View
        className="absolute top-0 items-center px-16"
        style={[
          { width: layout.windowWidth, left: avatar.x - layout.windowWidth / 2 },
          styles.scaleFromTop,
          nameStyle,
        ]}
      >
        <Text
          numberOfLines={1}
          maxFontSizeMultiplier={1.2}
          className="text-[28px] font-bold text-text"
          style={{ lineHeight: NAME_HEIGHT }}
        >
          {name}
        </Text>
        <Animated.View style={nicknameStyle}>
          <Text
            numberOfLines={1}
            maxFontSizeMultiplier={1.2}
            className="text-sm text-text-muted"
            style={{ lineHeight: NICKNAME_HEIGHT }}
          >
            {nickname ? `@${nickname}` : t("Choose a nickname")}
          </Text>
        </Animated.View>
      </Animated.View>
    </View>
  );
}

function MeltLiquid({
  avatar,
  expansion,
  island,
  progress,
  topInset,
}: {
  avatar: Circle;
  expansion: SharedValue<number>;
  island: Island;
  progress: SharedValue<number>;
  topInset: number;
}) {
  const svgLeft = Math.floor(
    Math.min(island.centerX - island.width / 2, avatar.x - avatar.radius) - 2,
  );
  const svgRight = Math.ceil(
    Math.max(island.centerX + island.width / 2, avatar.x + avatar.radius) + 2,
  );
  const svgTop = Math.max(0, Math.floor(island.centerY - island.height / 2) - 2);
  const svgBottom = Math.ceil(topInset + AVATAR_SIZE + NAME_TOP_GAP);
  const svgWidth = svgRight - svgLeft;
  const svgHeight = svgBottom - svgTop;

  const meltProgress = useDerivedValue(() => {
    const p = progress.get();
    if (p <= 0 || p >= MELTED || expansion.get() >= 0.01) return 0;
    return Math.round(p * 240) / 240;
  });

  const meltD = useDerivedValue(() => {
    const p = meltProgress.get();
    if (p <= 0) return "";
    return meltPath(island, meltAvatar(p, avatar, island.centerY)) ?? "";
  });

  const isVisible = useDerivedValue(() => meltD.get().length > 0);

  const containerStyle = useAnimatedStyle(() => ({
    opacity: isVisible.get() ? 1 : 0,
  }));

  const animatedProps = useAnimatedProps<PathProps>(() => {
    const d = meltD.get();
    return d ? { d } : {};
  });

  return (
    <Animated.View
      style={[
        {
          position: "absolute",
          left: svgLeft,
          top: svgTop,
          width: svgWidth,
          height: svgHeight,
        },
        containerStyle,
      ]}
    >
      <Svg
        width={svgWidth}
        height={svgHeight}
        viewBox={`${svgLeft} ${svgTop} ${svgWidth} ${svgHeight}`}
      >
        <AnimatedPath d="M0 0" animatedProps={animatedProps} fill="black" />
      </Svg>
    </Animated.View>
  );
}

function HeroPhoto({
  avatarUrl,
  expansion,
  layout,
  name,
  progress,
  scrollY,
}: {
  avatarUrl: string | null;
  expansion: SharedValue<number>;
  layout: HeroLayout;
  name: string;
  progress: SharedValue<number>;
  scrollY: SharedValue<number>;
}) {
  const { avatar, island, photoSize, topInset, windowWidth } = layout;
  const targetY = island?.centerY ?? topInset / 2;
  const pull = useDerivedValue(() => Math.max(0, -scrollY.get()));
  const expandedScrollY = useDerivedValue(() =>
    expansion.get() > 0 ? Math.max(0, scrollY.get()) : 0,
  );
  const contact = useDerivedValue(() =>
    island
      ? islandContact(island, meltAvatar(progress.get(), avatar, island.centerY)) *
        (1 - Math.min(1, expansion.get()))
      : 0,
  );

  const frameStyle = useAnimatedStyle(() => {
    const e = expansion.get();
    const p = progress.get();
    const pullY = pull.get();
    const melted = meltAvatar(p, avatar, targetY);
    const circleSize = melted.radius * 2 + pullY * 0.15;
    const size = interpolate(e, [0, 1], [circleSize, photoSize + pullY]);
    const scale = size / photoSize;
    const top = interpolate(e, [0, 1], [melted.y - melted.radius + pullY, -expandedScrollY.get()]);
    const centerX = interpolate(e, [0, 1], [avatar.x, windowWidth / 2]);

    return {
      opacity: island
        ? p < MELTED
          ? 1
          : 0
        : interpolate(p, [0.35, 0.8], [1, 0], Extrapolation.CLAMP),
      transform: [
        { translateX: centerX - photoSize / 2 },
        { translateY: top + size / 2 - photoSize / 2 },
        { scale },
      ],
    };
  });

  const photoBorderRadius = useDerivedValue(() => {
    const e = expansion.get();
    if (e <= 0) return photoSize / 2;
    if (e >= 1) return 0;
    const pullY = pull.get();
    const circleSize = meltAvatar(progress.get(), avatar, targetY).radius * 2 + pullY * 0.15;
    const size = interpolate(e, [0, 1], [circleSize, photoSize + pullY]);
    const radius = interpolate(e, [0, 1], [circleSize / 2, 0], Extrapolation.CLAMP);
    return radius / (size / photoSize);
  });

  const radiusStyle = useAnimatedStyle(() => ({
    borderRadius: photoBorderRadius.get(),
  }));

  const blurStyle = useAnimatedStyle(() => ({
    opacity: interpolate(contact.get(), [0.15, 0.55], [0, 1], Extrapolation.CLAMP),
  }));
  const shadeTranslateY = useDerivedValue(
    () => photoSize * interpolate(contact.get(), [0, 0.4], [-1, 0], Extrapolation.CLAMP),
  );
  const shadeStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: shadeTranslateY.get() }],
  }));
  const blackoutStyle = useAnimatedStyle(() => ({
    opacity: interpolate(contact.get(), [0.35, 0.95], [0, 1], Extrapolation.CLAMP),
  }));
  const expandedStyle = useAnimatedStyle(() => ({
    opacity: interpolate(expansion.get(), [0.15, 0.7], [0, 1], Extrapolation.CLAMP),
  }));

  return (
    <Animated.View
      className="absolute left-0 top-0 overflow-hidden"
      style={[{ width: photoSize, height: photoSize }, frameStyle, radiusStyle]}
    >
      <Avatar alt={name} className="size-full rounded-none">
        {avatarUrl ? <AvatarImage source={{ uri: avatarUrl }} /> : null}
        <AvatarFallback
          className="rounded-none bg-primary"
          initialsClassName="text-[150px] leading-[180px] text-primary-foreground"
        />
      </Avatar>
      {island && avatarUrl ? (
        <Animated.View className="absolute inset-0" style={blurStyle}>
          <StyledImage
            className="size-full"
            source={{ uri: avatarUrl }}
            contentFit="cover"
            cachePolicy="memory-disk"
            blurRadius={24}
          />
        </Animated.View>
      ) : null}
      {island ? (
        <>
          <Animated.View
            className="absolute inset-0 bg-linear-to-b from-black from-15% to-black/0 to-75%"
            style={shadeStyle}
          />
          <Animated.View className="absolute inset-0 bg-black" style={blackoutStyle} />
        </>
      ) : null}
      {avatarUrl && photoSize === windowWidth ? (
        <Animated.View className="absolute inset-0" style={expandedStyle}>
          <View className="absolute inset-x-0 top-0 h-1/3 bg-linear-to-b from-black/40 to-black/0" />
          <PhotoFade />
        </Animated.View>
      ) : null}
    </Animated.View>
  );
}

const PHOTO_FADE_STOPS = [
  { offset: 0, opacity: 0 },
  { offset: 0.14, opacity: 0.07 },
  { offset: 0.28, opacity: 0.26 },
  { offset: 0.42, opacity: 0.5 },
  { offset: 0.56, opacity: 0.74 },
  { offset: 0.7, opacity: 0.93 },
  { offset: 0.84, opacity: 1 },
];

function PhotoFade() {
  const background = useCSSVariable("--color-bg");
  const color = typeof background === "string" ? background : undefined;

  return (
    <View className="absolute inset-x-0 bottom-0 h-1/3">
      <Svg width="100%" height="100%">
        <Defs>
          <LinearGradient id="photo-fade" x1="0" y1="0" x2="0" y2="1">
            {PHOTO_FADE_STOPS.map(({ offset, opacity }) => (
              <Stop key={offset} offset={offset} stopColor={color} stopOpacity={opacity} />
            ))}
          </LinearGradient>
        </Defs>
        <Rect width="100%" height="100%" fill="url(#photo-fade)" />
      </Svg>
    </View>
  );
}

const styles = StyleSheet.create({
  scaleFromTop: { transformOrigin: "top" },
});
