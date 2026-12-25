import { afterEach, describe, expect, it, vi } from "vitest";
import { chooseGiftDesign, rememberGiftDesign } from "./gift-design-choice";
import { PACKAGING_DESIGNS } from "./gift-packaging-geometry";

const { saved } = vi.hoisted(() => ({ saved: new Map<string, number>() }));
vi.mock("@/lib/storage", () => ({
  PREFERENCE_KEYS: { giftDesign: (packaging: string, id: string) => `${packaging}.${id}` },
  preferencesStorage: {
    getNumber: (key: string) => saved.get(key),
    set: (key: string, value: number) => saved.set(key, value),
  },
}));

afterEach(() => {
  saved.clear();
  vi.restoreAllMocks();
});

describe("gift design choice", () => {
  it("can pack with every design", () => {
    const { paper } = PACKAGING_DESIGNS;
    const random = vi.spyOn(Math, "random");
    const picked = [0, 0.5, 0.999].map((value) => {
      random.mockReturnValue(value);
      return chooseGiftDesign("paper", "mug", true);
    });
    expect(new Set(picked)).toEqual(new Set(paper));
  });

  it("unpacks the design the item was packed with, for the paper and the box apart", () => {
    const [, stripes] = PACKAGING_DESIGNS.paper;
    const [, , string] = PACKAGING_DESIGNS.box;
    rememberGiftDesign("paper", "mug", stripes!);
    rememberGiftDesign("box", "mug", string!);
    vi.spyOn(Math, "random").mockReturnValue(0);
    expect(chooseGiftDesign("paper", "mug", false)).toBe(stripes);
    expect(chooseGiftDesign("box", "mug", false)).toBe(string);
  });

  it("still unpacks an item that was packed elsewhere", () => {
    expect(PACKAGING_DESIGNS.box).toContain(chooseGiftDesign("box", "mug", false));
  });
});
