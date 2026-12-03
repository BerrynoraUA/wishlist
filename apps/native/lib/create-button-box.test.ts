import { afterEach, describe, expect, it, vi } from "vitest";

const fixture = vi.hoisted(() => ({ bottom: 24, glass: false, rtl: false }));

vi.mock("expo-glass-effect", () => ({ isLiquidGlassAvailable: () => fixture.glass }));
vi.mock("react-native", () => ({
  I18nManager: {
    get isRTL() {
      return fixture.rtl;
    },
  },
  useWindowDimensions: () => ({ width: 400, height: 800 }),
}));
vi.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: fixture.bottom, left: 0 }),
}));

afterEach(() => {
  fixture.bottom = 24;
  fixture.glass = false;
  fixture.rtl = false;
  vi.unstubAllEnvs();
  vi.resetModules();
});

describe("create button arrow target", () => {
  it("targets the raised Android button above the tab bar", async () => {
    vi.stubEnv("EXPO_OS", "android");
    const { useCreateButtonCenter } = await import("./create-button-box");
    expect(useCreateButtonCenter()).toEqual({ x: 200, y: 728, radius: 26 });

    fixture.bottom = 0;
    expect(useCreateButtonCenter()).toEqual({ x: 200, y: 744, radius: 26 });
  });

  it("keeps the classic iOS button position", async () => {
    vi.stubEnv("EXPO_OS", "ios");
    const { useCreateButtonCenter } = await import("./create-button-box");
    expect(useCreateButtonCenter()).toEqual({ x: 200, y: 745, radius: 26 });
  });

  it("targets the button detached beside the floating Liquid Glass bar", async () => {
    vi.stubEnv("EXPO_OS", "ios");
    fixture.glass = true;
    const { useCreateButtonCenter } = await import("./create-button-box");
    expect(useCreateButtonCenter()).toEqual({ x: 347, y: 747, radius: 29 });
  });
});

describe("iOS tab highlights", () => {
  const screen = { width: 400, height: 800, insets: { bottom: 34, left: 0, right: 0 } };
  const right = (box?: { x: number; width: number }) => (box?.x ?? 0) + (box?.width ?? 0);

  it("follows the floating capsule beside the detached Create button", async () => {
    vi.stubEnv("EXPO_OS", "ios");
    fixture.glass = true;
    const { getIosTabBoxes } = await import("./create-button-box");
    const boxes = getIosTabBoxes(screen);
    const wishlists = boxes.get("nav-wishlists");
    const profile = boxes.get("nav-profile");
    const create = boxes.get("nav-create");

    // The first tab starts inside the screen edge instead of being cut off by it.
    expect(wishlists?.x).toBe(28);
    // The last tab ends before the Create button, which keeps its own round box.
    expect(right(profile)).toBeLessThan(create?.x ?? 0);
    expect(create).toEqual({ x: 318, y: 718, width: 58, height: 58 });
    expect(boxes.get("nav-friends")).toEqual({ x: 171, y: 722, width: 63.5, height: 50 });
  });

  it("mirrors the floating capsule in right-to-left layouts", async () => {
    vi.stubEnv("EXPO_OS", "ios");
    fixture.glass = true;
    fixture.rtl = true;
    const { getIosTabBoxes } = await import("./create-button-box");
    const boxes = getIosTabBoxes(screen);

    expect(boxes.get("nav-create")?.x).toBe(24);
    expect(right(boxes.get("nav-wishlists"))).toBe(372);
    expect(boxes.get("nav-profile")?.x).toBeGreaterThan(right(boxes.get("nav-create")));
  });

  it("keeps five equal slots on the classic bar", async () => {
    vi.stubEnv("EXPO_OS", "ios");
    const { getIosTabBoxes } = await import("./create-button-box");
    const boxes = getIosTabBoxes(screen);

    expect(boxes.get("nav-wishlists")).toEqual({ x: 8, y: 706, width: 64, height: 58 });
    expect(boxes.get("nav-profile")).toEqual({ x: 328, y: 706, width: 64, height: 58 });
    expect(boxes.get("nav-create")).toEqual({ x: 174, y: 709, width: 52, height: 52 });
  });
});

describe("iPhone Duo tab rail", () => {
  // Item centers read from the iOS 27.2 simulator: accessibility frames when closed,
  // pixel extents of the icons when open.
  const poses = [
    {
      pose: "closed",
      screen: { width: 466, height: 678, insets: { bottom: 34, left: 0, right: 84 } },
      x: 411,
      tabsY: [401.7, 451.7, 501.7, 551.7],
      createY: 618.7,
    },
    {
      pose: "open",
      screen: { width: 951, height: 669, insets: { bottom: 34, left: 0, right: 84 } },
      x: 902.5,
      tabsY: [403.5, 453.5, 503.5, 553.5],
      createY: 620.5,
    },
  ];
  const tabs = ["nav-wishlists", "nav-secret-santa", "nav-friends", "nav-profile"];
  const center = (box?: { x: number; y: number; width: number; height: number }) => ({
    x: (box?.x ?? 0) + (box?.width ?? 0) / 2,
    y: (box?.y ?? 0) + (box?.height ?? 0) / 2,
  });

  for (const rtl of [false, true]) {
    for (const { pose, screen, x, tabsY, createY } of poses) {
      it(`rings each rail button when ${pose}${rtl ? " in RTL" : ""}`, async () => {
        vi.stubEnv("EXPO_OS", "ios");
        fixture.glass = true;
        fixture.rtl = rtl;
        const { getIosTabBoxes } = await import("./create-button-box");
        const boxes = getIosTabBoxes(screen);

        tabs.forEach((id, index) => {
          const { x: cx, y: cy } = center(boxes.get(id));
          expect(Math.abs(cx - x)).toBeLessThanOrEqual(4);
          expect(Math.abs(cy - tabsY[index])).toBeLessThanOrEqual(2);
        });
        const create = center(boxes.get("nav-create"));
        expect(Math.abs(create.x - x)).toBeLessThanOrEqual(4);
        expect(Math.abs(create.y - createY)).toBeLessThanOrEqual(2);
      });
    }
  }
});
