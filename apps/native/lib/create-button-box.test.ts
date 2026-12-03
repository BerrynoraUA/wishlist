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
