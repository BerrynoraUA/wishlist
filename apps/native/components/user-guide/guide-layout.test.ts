import { describe, expect, it } from "vitest";
import { isGuideTargetVisible, placeGuideCard, placeGuideTooltip } from "./guide-layout";

const screen = { cardHeight: 120, defaultTop: 540, maxBottom: 780, minTop: 70 };
const overlaps = (top: number, span: { top: number; bottom: number }) =>
  top < span.bottom && top + screen.cardHeight > span.top;

describe("guide card placement", () => {
  it("sits just above a tab bar highlight instead of over the screen content", () => {
    const tabTooltip = { top: 705, bottom: 860 };
    const top = placeGuideCard({ ...screen, avoid: tabTooltip });
    expect(top).toBe(577);
    expect(overlaps(top, tabTooltip)).toBe(false);
  });

  it("moves below a mid-screen target and its tooltip when there is room", () => {
    const card = { top: 315, bottom: 600 };
    const top = placeGuideCard({ ...screen, avoid: card });
    expect(top).toBe(608);
    expect(overlaps(top, card)).toBe(false);
  });

  it("goes above a target that leaves no room below", () => {
    const tall = { top: 400, bottom: 700 };
    const top = placeGuideCard({ ...screen, avoid: tall });
    expect(top).toBe(272);
    expect(overlaps(top, tall)).toBe(false);
  });

  it("stays put for a target near the top", () => {
    expect(placeGuideCard({ ...screen, avoid: { top: 60, bottom: 160 } })).toBe(540);
  });
});

describe("guide tooltip placement", () => {
  const bounds = { left: 12, right: 370, top: 76, bottom: 800 };

  it("fits a hint inside the Duo's physical safe area and leaves the rail clear", () => {
    const target = { x: 288, y: 721, width: 68, height: 44 };
    const placement = placeGuideTooltip({ target, bounds, footer: true, minHeight: 32 });

    expect(placement).toMatchObject({ left: 140, width: 230, side: "top", gap: 8 });
    expect(placement && placement.left + placement.arrowLeft + 6).toBe(322);
    expect(isGuideTargetVisible({ ...target, x: 385 }, bounds)).toBe(false);
  });

  it("uses the other side when a preferred placement would cover the target", () => {
    const target = { x: 10, y: 720, width: 80, height: 52 };
    expect(
      placeGuideTooltip({
        target,
        bounds,
        preferredSide: "bottom",
        minHeight: 72,
      }),
    ).toMatchObject({ side: "top", left: 12 });
  });

  it("fits narrow viewports and leaves room for assistive text sizes to scroll", () => {
    const target = { x: 128, y: 174, width: 40, height: 44 };
    expect(
      placeGuideTooltip({
        target,
        bounds: { left: 24, right: 192, top: 50, bottom: 274 },
        minHeight: 72,
      }),
    ).toMatchObject({ width: 168, left: 24, maxHeight: 116, side: "top" });
  });

  it("returns no pointer when the guide controls cannot fit on either side", () => {
    const target = { x: 88, y: 117, width: 44, height: 44 };
    expect(
      placeGuideTooltip({
        target,
        bounds: { ...bounds, bottom: 220 },
        minHeight: 72,
      }),
    ).toBeNull();
  });
});
