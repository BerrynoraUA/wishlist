import { describe, expect, it } from "vitest";
import { bakeMascot, layerIds, MASCOT_CANVAS, MASCOT_FEET } from "./bake";
import { MASCOT_MOTION, type MascotVariant } from "./motion";
import type { MascotLayer } from "./types";

const variants = Object.keys(MASCOT_MOTION) as MascotVariant[];
const AUTH_CROP_VARIANTS = new Set<MascotVariant>([
  "welcome-wave",
  "excited-cheer",
  "hands-over-eyes",
  "peeking",
  "sad-alone",
]);
const AUTH_CROP_HEIGHT = MASCOT_CANVAS * 0.88;

function collectSpriteBoxes(layers: readonly MascotLayer[]): readonly (readonly number[])[] {
  return layers.flatMap((layer) => {
    const own = layer.box && !/halo$/i.test(layer.id) ? [layer.box] : [];
    return [...own, ...collectSpriteBoxes(layer.children ?? [])];
  });
}

describe.each(variants)("%s", (variant) => {
  const baked = bakeMascot(variant);

  it("only moves layers the art has", () => {
    const known = new Set(["root", ...layerIds(baked.layout.layers)]);
    expect(Object.keys(baked.layers).filter((id) => !known.has(id))).toEqual([]);
  });

  it("closes its loop without a jump", () => {
    for (const [id, channels] of Object.entries(baked.layers)) {
      for (const [channel, table] of Object.entries(channels)) {
        const closes = Math.abs(table[0]! - table[table.length - 1]!) < 0.02;
        expect(closes, `${id}.${channel}`).toBe(true);
      }
    }
  });

  it("never teleports", () => {
    // Per 60 fps baked frame. The fastest honest moves are a blink and a hop.
    const limits = { x: 6, y: 6, rotate: 4, sx: 0.3, sy: 0.3, opacity: 0.3 };
    for (const [id, channels] of Object.entries(baked.layers)) {
      for (const [channel, table] of Object.entries(channels)) {
        // A part that's fully faded out may reset unseen, like a z starting its next rise.
        const shown = (i: number) => channels.opacity?.[i] !== 0 || channels.opacity?.[i + 1] !== 0;
        const steps = table.slice(1).map((v, i) => (shown(i) ? Math.abs(v - table[i]!) : 0));
        const biggest = Math.max(...steps);
        // A closed lid is part of a blink, the one move that's meant to be this fast.
        if (id.startsWith("closed") || (id.startsWith("eye") && channel === "opacity")) continue;
        expect(biggest, `${id}.${channel}`).toBeLessThan(limits[channel as keyof typeof limits]);
      }
    }
  });

  it("holds the finished drawing for reduced motion", () => {
    for (const [id, rest] of Object.entries(baked.rest)) {
      // Glow, sparkles and closed lids aren't in the art; the rest must sit where the art drew it.
      const extras = [
        "glow",
        "sparkA",
        "sparkB",
        "z1",
        "z2",
        "z3",
        "bulbOff",
        "closedL",
        "closedR",
      ];
      if (extras.includes(id)) continue;
      expect(Math.abs(rest.x), `${id}.x`).toBeLessThan(2.5);
      expect(Math.abs(rest.y), `${id}.y`).toBeLessThan(2.5);
      expect(Math.abs(rest.rotate), `${id}.rotate`).toBeLessThan(1.5);
      expect(Math.abs(rest.sy - 1), `${id}.sy`).toBeLessThan(0.03);
      expect(rest.opacity, `${id}.opacity`).toBe(1);
    }
  });

  it("has a finite authored entrance that lands cleanly at rest", () => {
    const { tracks, name } = baked.entrance;
    expect(tracks.opacity?.[0]).toBe(0);
    expect(tracks.opacity?.at(-1)).toBe(1);
    for (const [channel, table] of Object.entries(tracks)) {
      const rest = channel === "sx" || channel === "sy" || channel === "opacity" ? 1 : 0;
      expect(table.at(-1), channel).toBeCloseTo(rest, 5);
    }

    if (name === "drop" && tracks.y) {
      for (const y of tracks.y) {
        expect(y).toBeLessThanOrEqual(0);
      }
    }

    if (name === "settle" && tracks.y) {
      for (let i = 0; i < tracks.y.length; i++) {
        expect(tracks.y[i]).toBeLessThanOrEqual(0);
        if (i > 0) expect(tracks.y[i]).toBeGreaterThanOrEqual(tracks.y[i - 1]!);
      }
    }
  });

  if (AUTH_CROP_VARIANTS.has(variant)) {
    it("keeps its silhouette within the auth crop during entrance", () => {
      const [scale, fx, fy] = baked.layout.fit;
      const [px, py] = MASCOT_FEET;
      const boxes = collectSpriteBoxes(baked.layout.layers);
      const { frames, tracks } = baked.entrance;

      for (let i = 0; i <= frames; i++) {
        const tx = tracks.x?.[i] ?? 0;
        const ty = tracks.y?.[i] ?? 0;
        const rad = ((tracks.rotate?.[i] ?? 0) * Math.PI) / 180;
        const sx = tracks.sx?.[i] ?? 1;
        const sy = tracks.sy?.[i] ?? 1;
        const cos = Math.cos(rad);
        const sin = Math.sin(rad);

        for (const [bx, by, bw, bh] of boxes) {
          for (const [cx, cy] of [
            [bx!, by!],
            [bx! + bw!, by!],
            [bx!, by! + bh!],
            [bx! + bw!, by! + bh!],
          ]) {
            const xs = (fx! + cx! * scale! - px) * sx;
            const ys = (fy! + cy! * scale! - py) * sy;
            const xf = xs * cos - ys * sin + px + tx;
            const yf = xs * sin + ys * cos + py + ty;
            expect(xf, `frame ${i} x`).toBeGreaterThanOrEqual(0);
            expect(xf, `frame ${i} x`).toBeLessThanOrEqual(MASCOT_CANVAS);
            expect(yf, `frame ${i} y`).toBeGreaterThanOrEqual(0);
            expect(yf, `frame ${i} y`).toBeLessThanOrEqual(AUTH_CROP_HEIGHT);
          }
        }
      }
    });
  }
});
