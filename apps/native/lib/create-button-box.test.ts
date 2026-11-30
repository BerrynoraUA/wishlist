import { afterEach, describe, expect, it, vi } from "vitest";

const fixture = vi.hoisted(() => ({ bottom: 24, glass: false, iosVersion: "18.5" }));

vi.mock("expo-glass-effect", () => ({ isLiquidGlassAvailable: () => fixture.glass }));
vi.mock("react-native", () => ({
  I18nManager: { isRTL: false },
  Platform: {
    get Version() {
      return fixture.iosVersion;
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
  fixture.iosVersion = "18.5";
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

  it("targets the button iOS 26 detaches beside the floating bar", async () => {
    vi.stubEnv("EXPO_OS", "ios");
    fixture.glass = true;
    fixture.iosVersion = "26.1";
    const { useCreateButtonCenter } = await import("./create-button-box");
    expect(useCreateButtonCenter()).toEqual({ x: 347, y: 747, radius: 29 });
  });

  it("targets the middle of the floating bar on iOS 27, which keeps the button inline", async () => {
    vi.stubEnv("EXPO_OS", "ios");
    fixture.glass = true;
    fixture.iosVersion = "27.2";
    const { useCreateButtonCenter } = await import("./create-button-box");
    expect(useCreateButtonCenter()).toEqual({ x: 200, y: 747, radius: 29 });
  });
});
