import { describe, expect, it } from "vitest";
import { placeGuideCard } from "./guide-layout";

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
