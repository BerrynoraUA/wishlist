import {
  CIRCLE,
  CX,
  easeInOut,
  easeOut,
  groundShadow,
  mix,
  NOTHING,
  phase,
  PHOTO_SMALL_AT,
  placed,
  placeShape,
  polygon,
  PRESENT,
  round,
  twineKnotLayers,
  twineLayers,
  type PackagingDesign,
  type PackagingLayer,
  type Paint,
  type Point,
  type Shape,
} from "@/components/items/gift-packaging-shapes";

const BOX_HALF = 80;
const BOX_HEIGHT = 100;
const BOX_BASE = 250;
const BOX_DEPTH = 46;
/** Flaps lean outward past horizontal when open. */
const LID_OPEN = Math.PI * 1.16;

/** Box coordinates (x from the middle, y up, z 0 front to 1 back) to the stage. */
function boxPoint(x: number, y: number, z: number, packed: number): Point {
  "worklet";
  const rise = easeOut(phase(packed, 0.14, PHOTO_SMALL_AT));
  const scale = mix(0.8, 1, rise);
  return [
    CX + x * (1 - 0.14 * z) * scale,
    BOX_BASE + 44 * (1 - rise) - (y + BOX_DEPTH * z) * scale,
  ];
}

function boxOpacity(packed: number) {
  "worklet";
  return phase(packed, 0.15, 0.2);
}

type BoxPoint = readonly [x: number, y: number, z: number];

function boxLayer(
  id: string,
  colors: Paint,
  points: readonly BoxPoint[],
  opacity = 1,
): PackagingLayer {
  return {
    id,
    ...colors,
    d: (packed) => {
      "worklet";
      return polygon(points.map(([x, y, z]) => boxPoint(x, y, z, packed)));
    },
    opacity: (packed) => {
      "worklet";
      return opacity * boxOpacity(packed);
    },
  };
}

type Lid = { id: string; direction: -1 | 1; from: number; to: number; shade: number };
/** The first lid to close lies under the other. */
function lidsClosing(first: "left" | "right"): readonly Lid[] {
  const left = { id: "lid-left", direction: -1, shade: 0 } as const;
  const right = { id: "lid-right", direction: 1, shade: 0.07 } as const;
  const [under, over] = first === "left" ? [left, right] : [right, left];
  return [
    { ...under, from: 0.54, to: 0.68 },
    { ...over, from: 0.58, to: 0.72 },
  ];
}

function lidAngle(lid: Lid, packed: number) {
  "worklet";
  return LID_OPEN * (1 - easeInOut(phase(packed, lid.from, lid.to)));
}

function lidOutline(lid: Lid, packed: number): Point[] {
  "worklet";
  const angle = lidAngle(lid, packed);
  const x = lid.direction * (BOX_HALF - BOX_HALF * Math.cos(angle));
  const y = BOX_HEIGHT + BOX_HALF * Math.sin(angle);
  return [
    boxPoint(lid.direction * BOX_HALF, BOX_HEIGHT, 0, packed),
    boxPoint(lid.direction * BOX_HALF, BOX_HEIGHT, 1, packed),
    boxPoint(x, y, 1, packed),
    boxPoint(x, y, 0, packed),
  ];
}

/** True while the printed side of the flap faces the viewer, from its winding on screen. */
function showsOutside(lid: Lid, packed: number) {
  "worklet";
  const [a, b, , c] = lidOutline(lid, packed);
  const cross = (b![0] - a![0]) * (c![1] - a![1]) - (b![1] - a![1]) * (c![0] - a![0]);
  return cross * lid.direction < 0;
}

function lidLayers(lid: Lid): PackagingLayer[] {
  const { id } = lid;
  const face = (outside: boolean) => (packed: number) => {
    "worklet";
    return showsOutside(lid, packed) === outside ? polygon(lidOutline(lid, packed)) : NOTHING;
  };
  return [
    {
      id: `${id}-inside`,
      fill: "#C79A66",
      stroke: "#B98A55",
      strokeWidth: 1.2,
      d: face(false),
      opacity: boxOpacity,
    },
    {
      id: `${id}-outside`,
      fill: "url(#kraft-top)",
      stroke: "#C7965C",
      strokeWidth: 1.2,
      d: face(true),
      opacity: boxOpacity,
    },
    {
      id: `${id}-shade`,
      fill: "#5A3512",
      d: (packed) => {
        "worklet";
        return polygon(lidOutline(lid, packed));
      },
      opacity: (packed) => {
        "worklet";
        const angle = lidAngle(lid, packed);
        return (0.22 * Math.abs(Math.sin(angle)) + lid.shade) * boxOpacity(packed);
      },
    },
  ];
}

const BOX_BACK: PackagingLayer[] = [
  ...groundShadow("box-shadow", BOX_BASE + 2, 98, boxOpacity),
  boxLayer("box-inside", { fill: "url(#kraft-inside)" }, [
    [-BOX_HALF, BOX_HEIGHT, 0],
    [-BOX_HALF, BOX_HEIGHT, 1],
    [BOX_HALF, BOX_HEIGHT, 1],
    [BOX_HALF, BOX_HEIGHT, 0],
  ]),
  ...([-1, 1] as const).map((side) =>
    boxLayer(
      `box-inside-${side}`,
      { fill: "#6E4520" },
      [
        [side * BOX_HALF, BOX_HEIGHT, 0],
        [side * BOX_HALF, BOX_HEIGHT, 1],
        [side * BOX_HALF, BOX_HEIGHT - BOX_DEPTH, 1],
      ],
      side < 0 ? 0.55 : 0.35,
    ),
  ),
  boxLayer("box-back-rim", { stroke: "#E9C794", strokeWidth: 2 }, [
    [-BOX_HALF, BOX_HEIGHT, 1],
    [BOX_HALF, BOX_HEIGHT, 1],
  ]),
];

const ARROW: Shape = [
  ["M", 0, -9],
  ["L", 7, -1],
  ["L", 2.6, -1],
  ["L", 2.6, 8],
  ["L", -2.6, 8],
  ["L", -2.6, -1],
  ["L", -7, -1],
  ["Z"],
];

const BOX_WALL: PackagingLayer[] = [
  boxLayer("box-front", { fill: "url(#kraft-front)", stroke: "#B98A55", strokeWidth: 1.2 }, [
    [-BOX_HALF, 0, 0],
    [-BOX_HALF, BOX_HEIGHT, 0],
    [BOX_HALF, BOX_HEIGHT, 0],
    [BOX_HALF, 0, 0],
  ]),
  {
    id: "box-print",
    fill: "#8A5A2B",
    d: (packed) => {
      "worklet";
      const [left, y] = boxPoint(48, 22, 0, packed);
      const [right] = boxPoint(64, 22, 0, packed);
      const base = `M${round(left - 8)} ${round(y + 11)}H${round(right + 8)}V${round(y + 13)}H${round(left - 8)}Z`;
      return placeShape(ARROW, left, y, 0.9, 0.9) + placeShape(ARROW, right, y, 0.9, 0.9) + base;
    },
    opacity: (packed) => {
      "worklet";
      return 0.5 * boxOpacity(packed);
    },
  },
  boxLayer("box-front-rim", { stroke: "#EFD2A4", strokeWidth: 2 }, [
    [-BOX_HALF, BOX_HEIGHT, 0],
    [BOX_HALF, BOX_HEIGHT, 0],
  ]),
];

const SEAM: PackagingLayer = {
  id: "seam",
  stroke: "#8A5A2B",
  strokeWidth: 1.4,
  d: (packed) => {
    "worklet";
    if (packed < 0.72) return NOTHING;
    return polygon([boxPoint(0, BOX_HEIGHT, 0, 1), boxPoint(0, BOX_HEIGHT, 1, 1)]);
  },
  opacity: () => {
    "worklet";
    return 0.6;
  },
};

const TAPE = 14;
const TAPE_DROP = 38;

function tapeLayers(top: string, front: string): PackagingLayer[] {
  return [
    {
      id: "tape-top",
      fill: top,
      d: (packed) => {
        "worklet";
        const t = phase(packed, 0.72, 0.82);
        if (t === 0) return NOTHING;
        return polygon([
          boxPoint(-TAPE, BOX_HEIGHT, 1, 1),
          boxPoint(TAPE, BOX_HEIGHT, 1, 1),
          boxPoint(TAPE, BOX_HEIGHT, 1 - t, 1),
          boxPoint(-TAPE, BOX_HEIGHT, 1 - t, 1),
        ]);
      },
      opacity: () => {
        "worklet";
        return 0.85;
      },
    },
    {
      id: "tape-front",
      fill: front,
      d: (packed) => {
        "worklet";
        const t = easeOut(phase(packed, 0.82, 0.9));
        if (t === 0) return NOTHING;
        const edge = BOX_BASE - BOX_HEIGHT;
        const end = edge + TAPE_DROP * t;
        const points: Point[] = [
          [CX - TAPE, edge],
          [CX + TAPE, edge],
        ];
        // The torn end of the strip.
        for (let tooth = 0; tooth <= 8; tooth += 1) {
          points.push([
            CX + TAPE - (tooth * TAPE) / 4,
            end - (tooth % 2) * Math.min(3, end - edge),
          ]);
        }
        return polygon(points);
      },
      opacity: () => {
        "worklet";
        return 0.9;
      },
    },
  ];
}

/** The brand name in single strokes, each letter one unit tall around its own middle. */
const WORDMARK: readonly { width: number; shape: Shape }[] = [
  {
    width: 1.2,
    shape: [
      ["M", -0.55, -0.5],
      ["L", -0.28, 0.5, 0, -0.25, 0.28, 0.5, 0.55, -0.5],
    ],
  },
  {
    width: 0.35,
    shape: [
      ["M", 0, -0.5],
      ["L", 0, 0.5],
    ],
  },
  {
    width: 0.85,
    shape: [
      ["M", 0.36, -0.32],
      ["C", 0.2, -0.56, -0.36, -0.58, -0.36, -0.24],
      ["C", -0.36, 0.06, 0.38, -0.06, 0.38, 0.25],
      ["C", 0.38, 0.58, -0.24, 0.56, -0.4, 0.3],
    ],
  },
  {
    width: 0.9,
    shape: [
      ["M", -0.36, -0.5],
      ["L", -0.36, 0.5],
      ["M", 0.36, -0.5],
      ["L", 0.36, 0.5],
      ["M", -0.36, 0],
      ["L", 0.36, 0],
    ],
  },
  {
    width: 0.78,
    shape: [
      ["M", -0.3, -0.5],
      ["L", -0.3, 0.5, 0.34, 0.5],
    ],
  },
  {
    width: 0.95,
    shape: [
      ["M", -0.42, 0.5],
      ["L", 0, -0.5, 0.42, 0.5],
      ["M", -0.27, 0.18],
      ["L", 0.27, 0.18],
    ],
  },
  {
    width: 0.92,
    shape: [
      ["M", -0.37, 0.5],
      ["L", -0.37, -0.5, 0.37, 0.5, 0.37, -0.5],
    ],
  },
  {
    width: 0.8,
    shape: [
      ["M", 0.34, -0.5],
      ["L", -0.3, -0.5, -0.3, 0.5, 0.34, 0.5],
      ["M", -0.3, 0],
      ["L", 0.24, 0],
    ],
  },
];

/** A postmark: the ring with the name around a present, then the lines that cancel it. */
const POSTMARK_TILT = -0.17;
const RING_RADIUS = 27;
/** The ring sits left of the middle of the mark, to leave room for the lines. */
const RING_X = -25;
const LETTER_RADIUS = RING_RADIUS * 0.8;
const LETTER_SIZE = 6.3;
const LETTER_GAP = 0.28;

function dot(angle: number): Shape {
  const x = RING_X + LETTER_RADIUS * Math.cos(angle);
  const y = LETTER_RADIUS * Math.sin(angle);
  return [
    ["M", x, y],
    ["L", x + 0.1, y],
  ];
}

const POSTMARK_NAME: Shape = (() => {
  const length = WORDMARK.reduce((sum, { width }) => sum + width + LETTER_GAP, -LETTER_GAP);
  let start = -length / 2;
  return WORDMARK.flatMap(({ width, shape }) => {
    const angle = ((start + width / 2) * LETTER_SIZE) / LETTER_RADIUS;
    start += width + LETTER_GAP;
    const x = RING_X + LETTER_RADIUS * Math.sin(angle);
    return placed(shape, x, -LETTER_RADIUS * Math.cos(angle), LETTER_SIZE, angle);
  });
})();

const POSTMARK_LINES: Shape = [-12, -4, 4, 12].flatMap((y) => {
  const start = RING_X + Math.sqrt(RING_RADIUS ** 2 - y ** 2) + 3;
  const line: [string, ...number[]][] = [["M", start, y]];
  for (let x = start, up = -1; x < 53; x += 5.5, up = -up) {
    line.push(["C", x + 1.8, y + 2.1 * up, x + 3.7, y + 2.1 * up, x + 5.5, y]);
  }
  return line;
});
const POSTMARK_BOLD: Shape = [
  ...placed(CIRCLE, RING_X, 0, RING_RADIUS),
  ...placed(PRESENT, RING_X, 0),
  ...dot(0),
  ...dot(Math.PI),
  ...POSTMARK_LINES,
];
const POSTMARK_FINE: Shape = [
  ...placed(CIRCLE, RING_X, 0, RING_RADIUS * 0.6),
  ...POSTMARK_NAME,
  ...[-4, -3, -2, -1, 0, 1, 2, 3, 4].flatMap((step) => dot(Math.PI / 2 + step * 0.19)),
];

/** A rubber stamp that comes down `from` there and meets the box at `landsAt`. */
function postmarkLayers({
  at: [x, y],
  scale,
  color,
  from,
  landsAt,
}: {
  at: Point;
  scale: number;
  color: string;
  from: number;
  landsAt: number;
}): PackagingLayer[] {
  const layer = (id: string, mark: Shape, strokeWidth: number): PackagingLayer => {
    const shape = placed(mark, 0, 0, scale, POSTMARK_TILT);
    return {
      id,
      stroke: color,
      strokeWidth,
      d: (packed) => {
        "worklet";
        // Speeds up into the cardboard and stops dead: a stamp does not bounce.
        const t = phase(packed, from, landsAt);
        if (t === 0) return NOTHING;
        const size = mix(1.25, 1, t * t);
        return placeShape(shape, x, y, size, size);
      },
      opacity: (packed) => {
        "worklet";
        // On its way down it is faint, and the ink shows where it lands.
        return 0.25 * phase(packed, from, landsAt) + 0.55 * phase(packed, landsAt, 0.995);
      },
    };
  };
  return [
    layer("postmark", POSTMARK_BOLD, 1.6 * Math.sqrt(scale)),
    layer("postmark-fine", POSTMARK_FINE, 1.25 * Math.sqrt(scale)),
  ];
}

const POSTAGE = { x: 115, y: 201, tilt: -0.07 };
// Not in the object above: production builds fold maths on destructured constants to NaN.
const POSTAGE_RIGHT = 18;
const POSTAGE_BOTTOM = 22.5;

/** An edge of a postage stamp from corner to corner, with a bite at every perforation. */
function perforated(from: Point, to: Point, bites: number): number[] {
  const [dx, dy] = [(to[0] - from[0]) / bites, (to[1] - from[1]) / bites];
  return Array.from({ length: bites }, (_, bite) =>
    // Half a tooth, the bite, half a tooth. Going clockwise, inwards is (-dy, dx).
    (
      [
        [0.24, 0],
        [0.32, 0.2],
        [0.5, 0.3],
        [0.68, 0.2],
        [0.76, 0],
      ] as const
    ).flatMap(([along, deep]) => [
      from[0] + dx * (bite + along) - dy * deep,
      from[1] + dy * (bite + along) + dx * deep,
    ]),
  ).flat();
}

function rectangle(halfWidth: number, halfHeight: number): Shape {
  return [
    ["M", -halfWidth, -halfHeight],
    ["L", halfWidth, -halfHeight, halfWidth, halfHeight, -halfWidth, halfHeight],
    ["Z"],
  ];
}

/** Put down flat a little before the postmark cancels it. */
function postageLayers(): PackagingLayer[] {
  const { x, y, tilt } = POSTAGE;
  const [right, bottom] = [POSTAGE_RIGHT, POSTAGE_BOTTOM];
  const teeth: Shape = [
    ["M", -right, -bottom],
    [
      "L",
      ...perforated([-right, -bottom], [right, -bottom], 7),
      right,
      -bottom,
      ...perforated([right, -bottom], [right, bottom], 9),
      right,
      bottom,
      ...perforated([right, bottom], [-right, bottom], 7),
      -right,
      bottom,
      ...perforated([-right, bottom], [-right, -bottom], 9),
    ],
    ["Z"],
  ];
  const layer = (id: string, mark: Shape, paint: Paint, dy = 0): PackagingLayer => {
    const shape = placed(mark, 0, 0, 1, tilt);
    return {
      id: `postage-${id}`,
      ...paint,
      d: (packed) => {
        "worklet";
        const t = phase(packed, 0.88, 0.945);
        if (t === 0) return NOTHING;
        const size = mix(1.35, 1, easeOut(t));
        return placeShape(shape, x, y + dy * (1 + 5 * (1 - t)), size, size);
      },
      opacity: (packed) => {
        "worklet";
        return phase(packed, 0.88, 0.905);
      },
    };
  };
  return [
    layer("shadow", rectangle(right, bottom), { fill: "rgba(70,35,8,0.25)" }, 1.6),
    layer("paper", teeth, { fill: "#FFF8EE" }),
    layer("field", rectangle(right - 4.5, bottom - 4.5), { fill: "url(#postage)" }),
    layer("print", placed(PRESENT, 0, 1, 1.15), { stroke: "#FFF1D6", strokeWidth: 1.7 }),
  ];
}

function boxDesign(
  first: "left" | "right",
  finish: PackagingLayer[],
  pressedAt?: number,
): PackagingDesign {
  return {
    back: BOX_BACK,
    front: [...BOX_WALL, ...lidsClosing(first).flatMap(lidLayers), SEAM, ...finish],
    pressedAt,
  };
}

const PINK_TWINE = { edge: "#9C2A62", light: "#F07FB6" };

export const BOX_DESIGNS: readonly PackagingDesign[] = [
  boxDesign(
    "right",
    [
      ...tapeLayers("#F0DDB4", "#E5CC9A"),
      ...postmarkLayers({ at: [149, 207], scale: 1, color: "#54290C", from: 0.9, landsAt: 0.96 }),
    ],
    0.96,
  ),
  boxDesign(
    "left",
    [
      ...tapeLayers("#F9C3DA", "#F2A9C9"),
      ...postageLayers(),
      ...postmarkLayers({
        at: [171, 210],
        scale: 0.81,
        color: "#3E2415",
        from: 0.94,
        landsAt: 0.975,
      }),
    ],
    0.975,
  ),
  boxDesign("right", [
    ...twineLayers(
      "twine-across",
      PINK_TWINE,
      [boxPoint(-BOX_HALF, BOX_HEIGHT, 0.5, 1), boxPoint(BOX_HALF, BOX_HEIGHT, 0.5, 1)],
      0.72,
      0.8,
    ),
    ...twineLayers(
      "twine-down",
      PINK_TWINE,
      [boxPoint(0, BOX_HEIGHT, 1, 1), boxPoint(0, BOX_HEIGHT, 0, 1), boxPoint(0, 0, 0, 1)],
      0.79,
      0.89,
    ),
    ...twineKnotLayers(
      PINK_TWINE,
      { fill: "#FFF6EA", stroke: "#B3306F" },
      boxPoint(0, BOX_HEIGHT, 0.5, 1),
      0.8,
    ),
  ]),
];
