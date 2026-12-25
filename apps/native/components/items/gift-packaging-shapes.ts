/**
 * What the present and the parcel are drawn with. Every function that runs per frame is a
 * worklet of `packed` (0 = loose photo, 1 = packed) and keeps no state, so the drawing scrubs
 * both ways. Worklets cannot be hoisted: define each one above its first use.
 */
export type Point = readonly [x: number, y: number];

export type PackagingLayer = {
  id: string;
  d: (packed: number) => string;
  opacity?: (packed: number) => number;
  fill?: string;
  stroke?: string;
  strokeWidth?: number;
};
/** One look of a packaging. All of them close over the photo at the same moments. */
export type PackagingDesign = {
  /** Drawn behind the photo, in paint order. */
  back: PackagingLayer[];
  /** Drawn over the photo, in paint order. */
  front: PackagingLayer[];
  /** Where a stamp meets the gift, which gives a little under it. */
  pressedAt?: number;
};
export type Paint = Pick<PackagingLayer, "fill" | "stroke" | "strokeWidth">;

export const STAGE = { width: 336, height: 276 } as const;

/** The photo gives up the full width until here, and the paper or box takes its place. */
export const PHOTO_SMALL_AT = 0.26;

export const CX = STAGE.width / 2;
export const NOTHING = "M0 0";

export function phase(value: number, from: number, to: number) {
  "worklet";
  return Math.min(1, Math.max(0, (value - from) / (to - from)));
}

export function easeInOut(t: number) {
  "worklet";
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

export function easeSine(t: number) {
  "worklet";
  return (1 - Math.cos(Math.PI * t)) / 2;
}

export function easeOut(t: number) {
  "worklet";
  return 1 - Math.pow(1 - t, 3);
}

export function easeOutBack(t: number) {
  "worklet";
  return 1 + 2.9 * Math.pow(t - 1, 3) + 1.9 * Math.pow(t - 1, 2);
}

export function mix(from: number, to: number, t: number) {
  "worklet";
  return from + (to - from) * t;
}

export function round(value: number) {
  "worklet";
  return Math.round(value * 10) / 10;
}

export function polygon(points: readonly Point[]) {
  "worklet";
  let d = "";
  for (let index = 0; index < points.length; index += 1) {
    const [x, y] = points[index]!;
    d += `${index === 0 ? "M" : "L"}${round(x)} ${round(y)}`;
  }
  return `${d}Z`;
}

export type Shape = readonly (readonly [command: string, ...coordinates: number[]])[];

/** With an `angle`, the shape is turned about its own origin. */
export function placeShape(
  shape: Shape,
  x: number,
  y: number,
  scaleX: number,
  scaleY: number,
  angle = 0,
) {
  "worklet";
  if (scaleY <= 0) return NOTHING;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  let d = "";
  for (const [command, ...coordinates] of shape) {
    d += command;
    for (let index = 0; index < coordinates.length; index += 2) {
      const dx = coordinates[index]! * scaleX;
      const dy = coordinates[index + 1]! * scaleY;
      d += `${round(x + dx * cos - dy * sin)} ${round(y + dx * sin + dy * cos)} `;
    }
  }
  return d;
}

export const ARC = 0.5523;
export const CIRCLE: Shape = [
  ["M", 1, 0],
  ["C", 1, ARC, ARC, 1, 0, 1],
  ["C", -ARC, 1, -1, ARC, -1, 0],
  ["C", -1, -ARC, -ARC, -1, 0, -1],
  ["C", ARC, -1, 1, -ARC, 1, 0],
  ["Z"],
];
export const PRESENT: Shape = [
  ["M", -7, -1],
  ["L", 7, -1, 7, 7.5, -7, 7.5],
  ["Z"],
  ["M", -8.5, -4.5],
  ["L", 8.5, -4.5, 8.5, -1, -8.5, -1],
  ["Z"],
  ["M", 0, -4.5],
  ["L", 0, 7.5],
  ["M", 0, -4.5],
  ["C", -2, -9.5, -7.5, -9, -5.5, -5.6],
  ["C", -4.8, -4.6, -2, -4.5, 0, -4.5],
  ["C", 2, -9.5, 7.5, -9, 5.5, -5.6],
  ["C", 4.8, -4.6, 2, -4.5, 0, -4.5],
];

/** Turned by `angle`, scaled and moved, once: the drawing itself only scales. */
export function placed(shape: Shape, x: number, y: number, scale = 1, angle = 0): Shape {
  const cos = Math.cos(angle) * scale;
  const sin = Math.sin(angle) * scale;
  return shape.map(([command, ...points]) => [
    command,
    ...points.map((value, index) =>
      index % 2 === 0
        ? x + value * cos - points[index + 1]! * sin
        : y + points[index - 1]! * sin + value * cos,
    ),
  ]);
}

/** Stacked translucent ellipses: a soft edge without a gradient. */
export function groundShadow(
  id: string,
  y: number,
  radius: number,
  opacity: (packed: number) => number,
): PackagingLayer[] {
  return [1, 0.86, 0.72, 0.58].map((size, index) => ({
    id: `${id}-${index}`,
    fill: "#000",
    d: () => {
      "worklet";
      return placeShape(CIRCLE, CX, y, radius * size, 13 * size);
    },
    opacity: (packed) => {
      "worklet";
      return 0.07 * opacity(packed);
    },
  }));
}

/** Draws a line along `points`, up to `t` of its length. */
export function drawAlong(points: readonly Point[], t: number) {
  "worklet";
  if (t === 0) return NOTHING;
  const lengths = points.slice(1).map(([x, y], index) => {
    const [fromX, fromY] = points[index]!;
    return Math.hypot(x - fromX, y - fromY);
  });
  let left = t * lengths.reduce((sum, length) => sum + length, 0);
  let d = `M${round(points[0]![0])} ${round(points[0]![1])}`;
  for (let index = 0; index < lengths.length && left > 0; index += 1) {
    const part = Math.min(1, left / lengths[index]!);
    const [fromX, fromY] = points[index]!;
    const [x, y] = points[index + 1]!;
    d += `L${round(mix(fromX, x, part))} ${round(mix(fromY, y, part))}`;
    left -= lengths[index]!;
  }
  return d;
}

/* ---------------------------------------------------------- Bow, twine and tag */

export const BOW_LOOP: Shape = [
  ["M", 0, 2],
  ["C", -8, -20, -34, -36, -47, -24],
  ["C", -58, -12, -46, 14, -30, 14],
  ["C", -18, 14, -8, 8, 0, 2],
  ["Z"],
];
export const BOW_HOLLOW: Shape = [
  ["M", -9, -1],
  ["C", -16, -14, -32, -23, -39, -16],
  ["C", -45, -8, -37, 5, -28, 5],
  ["C", -20, 5, -14, 2, -9, -1],
  ["Z"],
];
export const BOW_TAIL: Shape = [
  ["M", -3, 2],
  ["C", -10, 16, -20, 26, -32, 36],
  ["L", -21, 38],
  ["L", -17, 48],
  ["C", -6, 36, 2, 20, 5, 4],
  ["Z"],
];
export const BOW_KNOT: Shape = [
  ["M", -8, -8],
  ["C", -4, -11, 4, -11, 8, -8],
  ["C", 11, -3, 11, 5, 8, 10],
  ["C", 4, 13, -4, 13, -8, 10],
  ["C", -11, 5, -11, -3, -8, -8],
  ["Z"],
];
const TWINE_TAIL: Shape = [
  ["M", 0, 2],
  ["C", -6, 12, -20, 14, -24, 30],
];
const TAG: Shape = [["M", -5, 13], ["L", 5, 13, 12, 20, 12, 49, -12, 49, -12, 20], ["Z"]];

/** Springs open between `from` and `to`. `mirrored` draws the shape on both sides. */
export function bowLayer(
  id: string,
  shape: Shape,
  paint: Paint,
  {
    at: [x, y],
    from,
    to,
    mirrored = true,
    scale = 1,
    flatten = 1,
  }: {
    at: Point;
    from: number;
    to: number;
    mirrored?: boolean;
    scale?: number;
    flatten?: number;
  },
): PackagingLayer {
  return {
    id,
    ...paint,
    d: (packed) => {
      "worklet";
      const size = scale * easeOutBack(phase(packed, from, to));
      const left = placeShape(shape, x, y, size, size * flatten);
      return mirrored ? left + placeShape(shape, x, y, -size, size * flatten) : left;
    },
  };
}

export type TwineColors = { edge: string; light: string };

/** Twine is one line in its shadow colour with a thinner, lighter one on top. */
function twinePaints({ edge, light }: TwineColors) {
  return [
    { id: "edge", stroke: edge, strokeWidth: 4 },
    { id: "light", stroke: light, strokeWidth: 2.2 },
  ];
}

export function twineLayers(
  id: string,
  colors: TwineColors,
  points: readonly Point[],
  from: number,
  to: number,
): PackagingLayer[] {
  return twinePaints(colors).map((paint) => ({
    ...paint,
    id: `${id}-${paint.id}`,
    d: (packed) => {
      "worklet";
      return drawAlong(points, easeInOut(phase(packed, from, to)));
    },
  }));
}

/** The knot at `at`: a tag that swings to rest under a small bow of twine. */
export function twineKnotLayers(
  colors: TwineColors,
  tag: { fill: string; stroke: string },
  at: Point,
  flatten = 1,
): PackagingLayer[] {
  const [x, y] = at;
  const swung =
    (shape: Shape, dy = 0) =>
    (packed: number) => {
      "worklet";
      const t = phase(packed, 0.92, 1);
      if (t === 0) return NOTHING;
      const size = easeOut(Math.min(1, t * 2.5));
      const angle = -0.36 + 1.1 * (1 - t) * (1 - t) * Math.cos(t * 7);
      return placeShape(shape, x, y + dy, size, size, angle);
    };
  const bow = { at, from: 0.88, to: 0.95, scale: 0.62, flatten };
  return [
    { id: "tag-shadow", fill: "rgba(20,10,20,0.22)", d: swung(TAG, 3) },
    { id: "tag", fill: tag.fill, stroke: tag.stroke, strokeWidth: 1, d: swung(TAG) },
    {
      id: "tag-print",
      stroke: tag.stroke,
      strokeWidth: 1.4,
      d: swung(placed(PRESENT, 0, 36, 0.95)),
    },
    { id: "tag-hole", fill: tag.stroke, d: swung(placed(CIRCLE, 0, 20, 2.2)) },
    {
      id: "tag-string",
      stroke: colors.edge,
      strokeWidth: 1.6,
      d: swung([
        ["M", 0, 0],
        ["L", 0, 19],
      ]),
    },
    ...twinePaints(colors).flatMap(({ id, ...paint }) => [
      bowLayer(`twine-tail-${id}`, TWINE_TAIL, paint, bow),
      bowLayer(`twine-loop-${id}`, BOW_LOOP, paint, bow),
    ]),
    bowLayer(
      "twine-knot",
      CIRCLE,
      { fill: colors.light, stroke: colors.edge, strokeWidth: 1 },
      {
        ...bow,
        mirrored: false,
        scale: 4,
      },
    ),
  ];
}
