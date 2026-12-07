import { describe, expect, it } from "vitest";

import {
  HEADER_CARDS,
  HEADER_VIDEO,
  headerMotionPeak,
  headerVideoProblems,
} from "./showcase-header-video.ts";

const probe = (width: number, height: number, frameRate: string, duration: number) => ({
  streams: [{ codec_type: "video", width, height, avg_frame_rate: frameRate }],
  format: { duration: String(duration) },
});

describe("App Store header video", () => {
  it("accepts Apple's size, frame rates and lengths, and names what is off", () => {
    expect(headerVideoProblems(probe(3840, 1646, "30/1", 10))).toEqual([]);
    expect(headerVideoProblems(probe(3840, 1646, "60/1", 30))).toEqual([]);
    expect(headerVideoProblems(probe(1920, 823, "25/1", 4))).toEqual([
      "1920×823, expected 3840×1646",
      "25 fps, expected 30 or 60",
      "4s long, expected 5–30s",
    ]);
    expect(headerVideoProblems({ streams: [], format: { duration: "10" } })).toEqual([
      "no video stream",
    ]);
  });

  it("shows no prices or brand names (guideline 2.3.14)", () => {
    for (const card of HEADER_CARDS) {
      expect(card).not.toHaveProperty("price");
      expect(card.name).not.toMatch(/apple|airpods|kindle|sony|garmin|kobo|amazon/i);
    }
  });

  it("keeps every floating card on the canvas and out of the safe area", () => {
    const { width, height, safe } = HEADER_VIDEO;
    // A card is 900×312; its tilt adds at most ~80px to its height.
    HEADER_CARDS.forEach((card, index) => {
      const reach = Math.abs(headerMotionPeak(index)) + 80;
      expect(card.y - reach).toBeGreaterThanOrEqual(0);
      expect(card.y + 312 + reach).toBeLessThanOrEqual(height);
      expect(card.x).toBeGreaterThanOrEqual(0);
      expect(card.x + 900).toBeLessThanOrEqual(width);
      const overlapsSafe = card.x < safe.x + safe.width && card.x + 900 > safe.x;
      expect(overlapsSafe).toBe(false);
    });
  });
});
