import {
  FULL_WIDTH,
  loosePhotoSize,
  PACKAGING_GRADIENTS,
  photoFrame,
  stageFrame,
  type Packaging,
} from "@/components/items/gift-packaging-geometry";
import {
  STAGE,
  type PackagingDesign,
  type PackagingLayer,
} from "@/components/items/gift-packaging-shapes";
import { Icon } from "@/components/ui/icon";
import { StyledImage } from "@/components/ui/styled-image";
import type { Item } from "@wishlist/backend/types/item";
import { Gift } from "lucide-react-native";
import { View } from "react-native";
import Animated, {
  type SharedValue,
  useAnimatedProps,
  useAnimatedStyle,
} from "react-native-reanimated";
import Svg, { Defs, LinearGradient, Path, Stop } from "react-native-svg";

const AnimatedPath = Animated.createAnimatedComponent(Path);

function Layer({ layer, packed }: { layer: PackagingLayer; packed: SharedValue<number> }) {
  const { d, opacity, fill = "none", stroke, strokeWidth } = layer;
  const animatedProps = useAnimatedProps(() => ({
    d: d(packed.value),
    opacity: opacity ? opacity(packed.value) : 1,
  }));
  return (
    <AnimatedPath
      animatedProps={animatedProps}
      fill={fill}
      stroke={stroke}
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  );
}

function Drawing({ layers, packed }: { layers: PackagingLayer[]; packed: SharedValue<number> }) {
  return (
    <View className="absolute inset-0">
      <Svg width="100%" height="100%" viewBox={`0 0 ${STAGE.width} ${STAGE.height}`}>
        <Defs>
          {PACKAGING_GRADIENTS.map(({ id, y1, y2, stops }) => (
            <LinearGradient
              key={id}
              id={id}
              gradientUnits="userSpaceOnUse"
              x1={0}
              y1={y1}
              x2={0}
              y2={y2}
            >
              <Stop offset="0" stopColor={stops[0]} />
              <Stop offset="1" stopColor={stops[1]} />
            </LinearGradient>
          ))}
        </Defs>
        {layers.map((layer) => (
          <Layer key={layer.id} layer={layer} packed={packed} />
        ))}
      </Svg>
    </View>
  );
}

/**
 * The item's photo being wrapped (`paper`) or boxed (`box`), scrubbed by `packed`. With a
 * `result` it is over: a packed gift is only its drawing and a loose one only its photo.
 * The loose photo is a square of `width`, and the rest is drawn around it to that scale.
 */
export function GiftPackaging({
  packaging,
  design,
  packed,
  result,
  width,
  item,
}: {
  packaging: Packaging;
  design: PackagingDesign;
  packed: SharedValue<number>;
  result: "packed" | "loose" | null;
  width: number;
  item: Item;
}) {
  const { back, front, pressedAt } = design;
  const unit = width / FULL_WIDTH;
  const photoSize = loosePhotoSize(packaging);
  const stageStyle = useAnimatedStyle(() => {
    const { scale, y } = stageFrame(packaging, packed.value, pressedAt);
    return { transform: [{ translateY: y * unit }, { scale }] };
  });
  const photoStyle = useAnimatedStyle(() => {
    const { cy, size } = photoFrame(packaging, packed.value);
    return {
      transform: [{ translateY: (cy - photoSize / 2) * unit }, { scale: size / photoSize }],
    };
  });

  return (
    <Animated.View style={[{ width: STAGE.width * unit, height: STAGE.height * unit }, stageStyle]}>
      {result === "loose" ? null : <Drawing layers={back} packed={packed} />}
      {result === "packed" ? null : (
        <View className="absolute inset-x-0 top-0 items-center">
          <Animated.View
            className="items-center justify-center overflow-hidden rounded-2xl bg-bg-muted"
            style={[{ width: photoSize * unit, height: photoSize * unit }, photoStyle]}
          >
            {item.image_url ? (
              <StyledImage
                source={{ uri: item.image_url }}
                contentFit="cover"
                cachePolicy="memory-disk"
                className="size-full"
              />
            ) : (
              <Icon as={Gift} className="size-28 text-text-light" />
            )}
          </Animated.View>
        </View>
      )}
      {result === "loose" ? null : <Drawing layers={front} packed={packed} />}
    </Animated.View>
  );
}
