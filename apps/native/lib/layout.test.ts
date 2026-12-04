import { describe, expect, it, vi } from "vitest";

vi.mock("react-native", () => ({}));
vi.mock("react-native-safe-area-context", () => ({}));

const { computeContentLayout, FEED_GRID_GAPS } = await import("./layout");

// Window widths and horizontal safe-area insets measured on devices.
const PHONE = { windowWidth: 393, insetLeft: 0, insetRight: 0 };
const LARGE_PHONE = { windowWidth: 440, insetLeft: 0, insetRight: 0 };
const DUO_CLOSED = { windowWidth: 466, insetLeft: 0, insetRight: 84 };
const DUO_OPEN = { windowWidth: 951, insetLeft: 0, insetRight: 84 };
const FOLD_INNER = { windowWidth: 852, insetLeft: 0, insetRight: 0 };

const WISHLIST_FEED = { maxWidth: 1200, minCardWidth: 320, maxColumns: 3, gaps: FEED_GRID_GAPS };
const ITEM_GRID = { maxWidth: 1200, minCardWidth: 250, maxColumns: 4 };
const ROW_GRID = { maxWidth: 900, minCardWidth: 320, maxColumns: 2 };

describe("computeContentLayout", () => {
  it.each([PHONE, LARGE_PHONE, DUO_CLOSED])("keeps phone-width screens at one column", (device) => {
    for (const grid of [WISHLIST_FEED, ITEM_GRID, ROW_GRID]) {
      const layout = computeContentLayout({ ...device, ...grid });
      expect(layout.columns).toBe(1);
      expect(layout.cardWidth).toBe(layout.contentWidth);
    }
  });

  it("keeps content on the closed Duo clear of the right inset", () => {
    const layout = computeContentLayout({ ...DUO_CLOSED, ...ROW_GRID });

    expect(layout.insetRight).toBe(84);
    // 466 window - 84 inset - 16 gutter on each side.
    expect(layout.contentWidth).toBe(350);
  });

  it.each([
    ["Duo open", DUO_OPEN, { feed: 2, items: 3, rows: 2 }],
    ["Fold inner", FOLD_INNER, { feed: 2, items: 3, rows: 2 }],
  ])("fits more columns on the %s screen", (_, device, expected) => {
    expect(computeContentLayout({ ...device, ...WISHLIST_FEED }).columns).toBe(expected.feed);
    expect(computeContentLayout({ ...device, ...ITEM_GRID }).columns).toBe(expected.items);
    expect(computeContentLayout({ ...device, ...ROW_GRID }).columns).toBe(expected.rows);
  });

  it("fills the content width with cards and gaps", () => {
    const layout = computeContentLayout({ ...DUO_OPEN, ...ITEM_GRID });
    expect(layout.cardWidth * layout.columns + layout.gridGap * (layout.columns - 1)).toBeCloseTo(
      layout.contentWidth,
    );
    expect(layout.cardWidth).toBeGreaterThanOrEqual(ITEM_GRID.minCardWidth);
  });

  it("never grows the content past maxWidth", () => {
    const layout = computeContentLayout({
      windowWidth: 1366,
      insetLeft: 0,
      insetRight: 0,
      ...ROW_GRID,
    });
    expect(layout.contentWidth).toBe(900);
    expect(layout.columns).toBe(2);
  });
});
