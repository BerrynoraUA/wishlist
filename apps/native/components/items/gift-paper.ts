import {
  BOW_HOLLOW,
  BOW_KNOT,
  BOW_LOOP,
  BOW_TAIL,
  bowLayer,
  CX,
  easeInOut,
  easeSine,
  groundShadow,
  mix,
  NOTHING,
  phase,
  PHOTO_SMALL_AT,
  polygon,
  round,
  twineKnotLayers,
  twineLayers,
  type PackagingDesign,
  type PackagingLayer,
  type Point,
} from "@/components/items/gift-packaging-shapes";

export const PAPER_CY = 138;
const HALF = 64;
const PAPER_EDGE = 8;
/** One corner of the sheet, folded over its side: along the hinge, then out to the tip. */
const FLAP: readonly Point[] = [
  [0, -HALF],
  [6, -HALF],
  [70, 0],
  [6, HALF],
  [0, HALF],
];
type SideId = "left" | "right" | "bottom" | "top";
type Side = {
  id: SideId;
  out: Point;
  along: Point;
  from: number;
  to: number;
  shade: number;
};
const SIDES: Record<SideId, Pick<Side, "out" | "along" | "shade">> = {
  left: { out: [-1, 0], along: [0, 1], shade: 0.02 },
  right: { out: [1, 0], along: [0, 1], shade: 0.09 },
  bottom: { out: [0, 1], along: [1, 0], shade: 0.05 },
  top: { out: [0, -1], along: [1, 0], shade: 0 },
};
/** When each fold starts, and then when the last one ends. */
const FOLDS = [PHOTO_SMALL_AT, 0.38, 0.5, 0.6, 0.7] as const;

type Pattern = {
  /** Lines on one flap, as distances out from the hinge and along it. */
  marks: readonly (readonly [from: Point, to: Point])[];
  color: string;
  width: number;
  opacity: number;
};
type PaperStyle = {
  outside: string;
  outline: string;
  inside: string;
  insideOutline: string;
  sheetOutline: string;
  crease: string;
  edge: string;
  shade: string;
  shadow: string;
  patterns: readonly Pattern[];
};

const FLAP_DOTS: readonly Point[] = (() => {
  const dots: Point[] = [];
  for (let row = 0; row < 5; row += 1) {
    const out = 7 + row * 12;
    for (let column = -5; column <= 5; column += 1) {
      const along = column * 14 + (row % 2) * 7;
      if (Math.abs(along) + out < 66 && Math.abs(along) < HALF - 5) dots.push([out, along]);
    }
  }
  return dots;
})();
const DOTS: Pattern["marks"] = FLAP_DOTS.map((dot) => [dot, dot]);
/** They run out from the hinge, so they meet in a mitre where two flaps do. */
const STRIPES: Pattern["marks"] = [-52, -39, -26, -13, 0, 13, 26, 39, 52].map((along) => [
  [1, along],
  [66 - Math.abs(along), along],
]);
/** Short strokes that point every way, and never the same way as their neighbour. */
const CONFETTI: Pattern["marks"] = FLAP_DOTS.map(([out, along], index) => {
  const angle = index * 2.4;
  const [dx, dy] = [2.4 * Math.cos(angle), 2.4 * Math.sin(angle)];
  return [
    [out - dx, along - dy],
    [out + dx, along + dy],
  ];
});

function foldAngle(side: Side, packed: number) {
  "worklet";
  return Math.PI * easeInOut(phase(packed, side.from, side.to));
}

function sheetScale(packed: number) {
  "worklet";
  return mix(0.6, 1, easeSine(phase(packed, 0, PHOTO_SMALL_AT)));
}

/** A point on a flap after it has turned about its hinge, seen in slight perspective. */
function flapPoint(side: Side, angle: number, scale: number, [out, along]: Point): Point {
  "worklet";
  const lift = out * Math.sin(angle);
  const distance = HALF + out * Math.cos(angle);
  const zoom = scale * (1 + lift / 380);
  return [
    CX + (side.out[0] * distance + side.along[0] * along) * zoom,
    PAPER_CY + (side.out[1] * distance + side.along[1] * along) * zoom - lift * 0.08,
  ];
}

function flapOutline(side: Side, packed: number): Point[] {
  "worklet";
  const angle = foldAngle(side, packed);
  const scale = sheetScale(packed);
  return FLAP.map((point) => flapPoint(side, angle, scale, point));
}

function flapLayers(side: Side, style: PaperStyle): PackagingLayer[] {
  const { id } = side;
  const outlineWhen = (visible: (angle: number) => boolean, dy = 0) => {
    return (packed: number) => {
      "worklet";
      if (!visible(foldAngle(side, packed))) return NOTHING;
      return polygon(flapOutline(side, packed).map(([x, y]): Point => [x, y + dy]));
    };
  };
  const folding = (angle: number) => {
    "worklet";
    return angle > 0;
  };
  const inside = (angle: number) => {
    "worklet";
    return angle > 0 && angle < Math.PI / 2;
  };
  const outside = (angle: number) => {
    "worklet";
    return angle >= Math.PI / 2;
  };

  return [
    {
      id: `${id}-shadow`,
      fill: style.shadow,
      d: outlineWhen(folding, 3),
      opacity: () => {
        "worklet";
        return 0.13;
      },
    },
    {
      id: `${id}-inside`,
      fill: style.inside,
      stroke: style.insideOutline,
      strokeWidth: 1.5,
      d: outlineWhen(inside),
    },
    {
      id: `${id}-outside`,
      fill: style.outside,
      stroke: style.outline,
      strokeWidth: 1.5,
      d: outlineWhen(outside),
    },
    ...style.patterns.map(({ marks, color, width, opacity }, index) => ({
      id: `${id}-pattern-${index}`,
      stroke: color,
      strokeWidth: width,
      d: (packed: number) => {
        "worklet";
        const angle = foldAngle(side, packed);
        if (!outside(angle)) return NOTHING;
        let d = "";
        for (const [from, to] of marks) {
          const [x, y] = flapPoint(side, angle, 1, from);
          const [endX, endY] = flapPoint(side, angle, 1, to);
          // The extra bit makes a dot, which has no length, show.
          d += `M${round(x)} ${round(y)}L${round(endX)} ${round(endY)}h.01`;
        }
        return d;
      },
      opacity: () => {
        "worklet";
        return opacity;
      },
    })),
    {
      id: `${id}-shade`,
      fill: style.shade,
      d: outlineWhen(folding),
      opacity: (packed) => {
        "worklet";
        const angle = foldAngle(side, packed);
        return 0.3 * Math.sin(angle) + (angle > Math.PI / 2 ? side.shade : 0);
      },
    },
  ];
}

const RIBBON = 9;
const PAPER_TOP = PAPER_CY - HALF - 1;
const PAPER_BOTTOM = PAPER_CY + HALF + 1;
/** Where the ribbons cross, and which of them is laid first. */
type Cross = { at: Point; first: "down" | "across" };

/** Fills the ribbon band, or a stripe of it between `from` and `to` across its width. */
function ribbonLayer(
  id: string,
  fill: string,
  { at: [x, y], first }: Cross,
  from: number,
  to: number,
  opacity = 1,
): PackagingLayer[] {
  const down = first === "down" ? 0.7 : 0.79;
  const across = first === "down" ? 0.79 : 0.7;
  return [
    {
      id: `${id}-down`,
      fill,
      d: (packed) => {
        "worklet";
        const t = easeInOut(phase(packed, down, down + 0.09));
        if (t === 0) return NOTHING;
        const end = mix(PAPER_TOP, PAPER_BOTTOM + PAPER_EDGE, t);
        return `M${x + from} ${PAPER_TOP}H${x + to}V${round(end)}H${x + from}Z`;
      },
      opacity: () => {
        "worklet";
        return opacity;
      },
    },
    {
      id: `${id}-across`,
      fill,
      d: (packed) => {
        "worklet";
        const t = easeInOut(phase(packed, across, across + 0.09));
        if (t === 0) return NOTHING;
        const start = CX - HALF - 1;
        const end = mix(start, CX + HALF + 1, t);
        return `M${start} ${y + from}H${round(end)}V${y + to}H${start}Z`;
      },
      opacity: () => {
        "worklet";
        return opacity;
      },
    },
  ];
}

type RibbonColors = {
  base: string;
  light: string;
  dark: string;
  outline: string;
  tailOutline: string;
  loop: string;
  hollow: string;
  shadow: string;
};

function ribbonAndBow(cross: Cross, colors: RibbonColors): PackagingLayer[] {
  const { at } = cross;
  const bow = { at, from: 0.88, to: 1 };
  const loop = { fill: colors.loop, stroke: colors.outline, strokeWidth: 1 };
  return [
    ...ribbonLayer("ribbon-shadow", colors.shadow, cross, -RIBBON - 2, RIBBON + 2, 0.18),
    ...ribbonLayer("ribbon", colors.base, cross, -RIBBON, RIBBON),
    ...ribbonLayer("ribbon-light", colors.light, cross, -RIBBON + 3, -1),
    ...ribbonLayer("ribbon-dark", colors.dark, cross, RIBBON - 2.5, RIBBON),
    bowLayer(
      "bow-shadow",
      BOW_LOOP,
      { fill: "rgba(70,20,10,0.2)" },
      {
        ...bow,
        at: [at[0], at[1] + 5],
      },
    ),
    bowLayer(
      "bow-tail",
      BOW_TAIL,
      { fill: colors.hollow, stroke: colors.tailOutline, strokeWidth: 1 },
      bow,
    ),
    bowLayer("bow-loop", BOW_LOOP, loop, bow),
    bowLayer("bow-hollow", BOW_HOLLOW, { fill: colors.hollow }, bow),
    bowLayer("bow-knot", BOW_KNOT, loop, { ...bow, mirrored: false }),
  ];
}

function paperBack(sides: readonly Side[], style: PaperStyle): PackagingLayer[] {
  // Clockwise from the top, so the outline of the open sheet is one walk around it.
  const walk = (["top", "right", "bottom", "left"] as const).map((id) => ({
    side: sides.find((side) => side.id === id)!,
    reversed: id === "bottom" || id === "left",
  }));
  return [
    ...groundShadow("paper-shadow", PAPER_BOTTOM + PAPER_EDGE + 1, 78, (packed) => {
      "worklet";
      return phase(packed, 0.5, 0.65);
    }),
    {
      id: "sheet",
      fill: style.inside,
      stroke: style.sheetOutline,
      strokeWidth: 1.5,
      d: (packed) => {
        "worklet";
        if (packed === 0) return NOTHING;
        // One outline around the centre and every corner still lying flat.
        const scale = sheetScale(packed);
        const points: Point[] = [];
        for (const { side, reversed } of walk) {
          const flat = foldAngle(side, packed) === 0;
          const outline = flat ? FLAP : [FLAP[0]!, FLAP[4]!];
          for (let step = 0; step < outline.length; step += 1) {
            const point = outline[reversed ? outline.length - 1 - step : step]!;
            points.push(flapPoint(side, 0, scale, point));
          }
        }
        return polygon(points);
      },
    },
    {
      id: "creases",
      stroke: style.crease,
      strokeWidth: 1,
      d: (packed) => {
        "worklet";
        if (packed === 0) return NOTHING;
        const half = HALF * sheetScale(packed);
        return polygon([
          [CX - half, PAPER_CY - half],
          [CX + half, PAPER_CY - half],
          [CX + half, PAPER_CY + half],
          [CX - half, PAPER_CY + half],
        ]);
      },
      opacity: () => {
        "worklet";
        return 0.45;
      },
    },
  ];
}

function paperDesign(
  order: readonly SideId[],
  style: PaperStyle,
  finish: PackagingLayer[],
): PackagingDesign {
  const sides = order.map((id, index) => ({
    id,
    ...SIDES[id],
    from: FOLDS[index]!,
    to: FOLDS[index + 1]!,
  }));
  const bottom = sides.find(({ id }) => id === "bottom")!;
  return {
    back: paperBack(sides, style),
    front: [
      {
        id: "paper-edge",
        fill: style.edge,
        stroke: style.edge,
        strokeWidth: 1.5,
        d: (packed) => {
          "worklet";
          const t = phase(packed, (bottom.from + bottom.to) / 2, bottom.to);
          if (t === 0) return NOTHING;
          return `M${CX - HALF} ${PAPER_BOTTOM - 4}H${CX + HALF}V${round(PAPER_BOTTOM + PAPER_EDGE * t)}H${CX - HALF}Z`;
        },
      },
      ...sides.flatMap((side) => flapLayers(side, style)),
      ...finish,
    ],
  };
}

const CREAM_TWINE = { edge: "#B99A62", light: "#FFF3D6" };

export const PAPER_DESIGNS: readonly PackagingDesign[] = [
  paperDesign(
    ["left", "right", "bottom", "top"],
    {
      outside: "url(#paper-outside)",
      outline: "#EE86B8",
      inside: "url(#paper-inside)",
      insideOutline: "#F6CFE1",
      sheetOutline: "#F3B4D0",
      crease: "#E58FB6",
      edge: "#A93271",
      shade: "#8E1F58",
      shadow: "#5B0F38",
      patterns: [{ marks: DOTS, color: "#FFE3F0", width: 3.4, opacity: 0.75 }],
    },
    ribbonAndBow(
      { at: [CX, PAPER_CY], first: "down" },
      {
        base: "#F5B93A",
        light: "#FFE08A",
        dark: "#D9931F",
        outline: "#D9931F",
        tailOutline: "#C98518",
        loop: "url(#gold)",
        hollow: "url(#gold-dark)",
        shadow: "#5B0F38",
      },
    ),
  ),
  paperDesign(
    ["top", "bottom", "right", "left"],
    {
      outside: "url(#violet-outside)",
      outline: "#A594EC",
      inside: "url(#violet-inside)",
      insideOutline: "#D8CFF7",
      sheetOutline: "#BFB2F0",
      crease: "#9A8AE0",
      edge: "#4A379E",
      shade: "#2C1E7A",
      shadow: "#1D1450",
      patterns: [{ marks: STRIPES, color: "#FFFFFF", width: 3, opacity: 0.32 }],
    },
    ribbonAndBow(
      { at: [CX - 14, PAPER_CY - 14], first: "across" },
      {
        base: "#FBC4DA",
        light: "#FFF1F7",
        dark: "#EA94BA",
        outline: "#E58DB4",
        tailOutline: "#D9759F",
        loop: "url(#blush)",
        hollow: "url(#blush-dark)",
        shadow: "#1D1450",
      },
    ),
  ),
  paperDesign(
    ["right", "left", "top", "bottom"],
    {
      outside: "url(#navy-outside)",
      outline: "#5470B5",
      inside: "url(#navy-inside)",
      insideOutline: "#CBD6F0",
      sheetOutline: "#A9BAE2",
      crease: "#8197CC",
      edge: "#182552",
      shade: "#0C1638",
      shadow: "#0A1230",
      patterns: [
        {
          marks: CONFETTI.filter((_, index) => index % 2 === 0),
          color: "#FFD27A",
          width: 2.4,
          opacity: 0.9,
        },
        {
          marks: CONFETTI.filter((_, index) => index % 2 === 1),
          color: "#F59AC4",
          width: 2.4,
          opacity: 0.9,
        },
      ],
    },
    [
      ...twineLayers(
        "twine-across",
        CREAM_TWINE,
        [
          [CX - HALF - 1, PAPER_CY],
          [CX + HALF + 1, PAPER_CY],
        ],
        0.7,
        0.79,
      ),
      ...twineLayers(
        "twine-down",
        CREAM_TWINE,
        [
          [CX, PAPER_TOP],
          [CX, PAPER_BOTTOM + PAPER_EDGE],
        ],
        0.79,
        0.88,
      ),
      ...twineKnotLayers(CREAM_TWINE, { fill: "#FFF6EA", stroke: "#D8408A" }, [CX, PAPER_CY]),
    ],
  ),
];
