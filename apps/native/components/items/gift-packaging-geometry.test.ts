import { describe, expect, it } from "vitest";
import {
  FULL_WIDTH,
  PACKAGING_DESIGNS,
  photoFrame,
  stageFrame,
  type Packaging,
} from "./gift-packaging-geometry";
import { STAGE, type PackagingDesign } from "./gift-packaging-shapes";

type Outline = [x: number, y: number][];

function contains(outline: Outline, x: number, y: number) {
  let inside = false;
  outline.forEach(([ax, ay], index) => {
    const [bx, by] = outline.at(index - 1)!;
    if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) inside = !inside;
  });
  return inside;
}

/** The flaps, lids and front wall, read off the paths that draw them. */
function outlines({ front }: PackagingDesign, id: RegExp, packed: number) {
  return front
    .filter((layer) => id.test(layer.id))
    .map(
      (layer): Outline =>
        [...layer.d(packed).matchAll(/([\d.]+) ([\d.]+)/g)].map(([, x, y]) => [
          Number(x),
          Number(y),
        ]),
    );
}

function uncovered(packaging: Packaging, design: PackagingDesign, packed: number) {
  const { cy, size } = photoFrame(packaging, packed);
  const covers = outlines(design, /^box-front$|-shade$/, packed);
  const bottom = cy + size / 2;
  let points = 0;
  for (let x = STAGE.width / 2 - size / 2 + 0.37; x < STAGE.width / 2 + size / 2; x += 3) {
    for (let y = cy - size / 2 + 0.41; y < bottom; y += 3) {
      if (!covers.some((outline) => contains(outline, x, y))) points += 1;
    }
  }
  return points;
}

describe("gift packaging", () => {
  it.each(["paper", "box"] as const)("shows a loose photo at the full width (%s)", (packaging) => {
    const { size } = photoFrame(packaging, 0);
    expect(size * stageFrame(packaging, 0).scale).toBeCloseTo(FULL_WIDTH);
  });

  it.each([
    ["paper", 0.7],
    ["box", 0.72],
  ] as const)("covers the whole photo once any %s has closed", (packaging, coveredAt) => {
    for (const design of PACKAGING_DESIGNS[packaging]) {
      for (let packed: number = coveredAt; packed <= 1; packed += 0.04) {
        expect(uncovered(packaging, design, packed)).toBe(0);
      }
      expect(uncovered(packaging, design, 0.2)).toBeGreaterThan(0);
    }
  });

  it("keeps the photo between the walls of the box while it goes in", () => {
    for (let packed = 0.26; packed <= 0.54; packed += 0.01) {
      const { cy, size } = photoFrame("box", packed);
      const [wall] = outlines(PACKAGING_DESIGNS.box[0]!, /^box-front$/, packed);
      const [bottomLeft, topLeft] = wall!;
      if (cy + size / 2 < topLeft![1]) continue;
      expect(STAGE.width / 2 - size / 2).toBeGreaterThan(topLeft![0]);
      expect(cy + size / 2).toBeLessThan(bottomLeft![1]);
    }
  });
});
