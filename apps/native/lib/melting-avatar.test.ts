import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("react-native-reanimated", () => ({
  Extrapolation: { CLAMP: "clamp" },
  interpolate: (value: number, input: number[], output: number[]) => {
    if (value <= input[0]) return output[0];
    const next = input.findIndex((stop) => stop >= value);
    if (next === -1) return output[output.length - 1];
    const t = (value - input[next - 1]) / (input[next] - input[next - 1]);
    return output[next - 1] + t * (output[next] - output[next - 1]);
  },
}));

import { getIsland, meltAvatar, meltPath } from "./melting-avatar";

beforeEach(() => vi.stubEnv("EXPO_OS", "ios"));
afterEach(() => vi.unstubAllEnvs());

describe("getIsland", () => {
  it("finds no island on notched, home-button and Android phones", () => {
    expect(getIsland({ windowWidth: 390, topInset: 47 })).toBeNull();
    expect(getIsland({ windowWidth: 375, topInset: 20 })).toBeNull();
    vi.stubEnv("EXPO_OS", "android");
    expect(getIsland({ windowWidth: 412, topInset: 62 })).toBeNull();
  });
});

describe("meltPath", () => {
  // iPhone 16, iPhone 18 Pro, iPhone Air.
  it.each([59, 62, 68])("stays drawable for the whole melt under a %ipt inset", (topInset) => {
    const island = getIsland({ windowWidth: 402, topInset })!;
    const rest = { x: 201, y: topInset + 54, radius: 50 };
    const paths = Array.from({ length: 201 }, (_, step) =>
      meltPath(island, meltAvatar(step / 200, rest, island.centerY)),
    );

    // One unbroken stretch of liquid between rest and docked, with no invalid coordinates.
    const first = paths.findIndex((path) => path !== null);
    const end = paths.indexOf(null, first);
    expect(first).toBeGreaterThan(0);
    expect(end - first).toBeGreaterThan(100);
    expect(paths.slice(end).every((path) => path === null)).toBe(true);
    expect(paths.slice(first, end).join("")).not.toMatch(/NaN|Infinity/);
  });
});
