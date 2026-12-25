import { describe, expect, it } from "vitest";
import { curlBand, getPageCurl } from "@/lib/page-curl";

const PAGE_HEIGHT = 360;
const steps = Array.from({ length: 101 }, (_, index) => index / 100);

describe("page curl", () => {
  it("leaves a resting page untouched, so mounting or landing a turn never jumps", () => {
    const curl = getPageCurl(0, PAGE_HEIGHT);
    expect(curl).toMatchObject({ edge: PAGE_HEIGHT, backHeight: 0, tilt: 0 });
    expect(curlBand(300, 60, curl.curlStart)).toEqual({ translateY: 0, scaleY: 1 });
  });

  it("has nothing left to see once turned", () => {
    const curl = getPageCurl(1, PAGE_HEIGHT);
    expect(curl.edge).toBeCloseTo(0);
    expect(curl.backHeight).toBeCloseTo(0);
    expect(curl.tilt).toBeCloseTo(0);
  });

  it("only ever moves the edge up", () => {
    const edges = steps.map((progress) => getPageCurl(progress, PAGE_HEIGHT).edge);
    edges.slice(1).forEach((edge, index) => expect(edge).toBeLessThanOrEqual(edges[index]));
  });

  it("keeps neighbouring bands joined while they bend", () => {
    for (const progress of steps) {
      const { curlStart } = getPageCurl(progress, PAGE_HEIGHT);
      const upper = curlBand(200, 46, curlStart);
      const lower = curlBand(246, 46, curlStart);
      expect(200 + upper.translateY + 46 * upper.scaleY).toBeCloseTo(246 + lower.translateY);
    }
  });
});
