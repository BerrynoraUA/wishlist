import { describe, expect, it } from "vitest";
import { getKeyboardRevealOffset } from "./keyboard-reveal";

const page = {
  scrollY: 0,
  keyboardTop: 400,
  sectionBottom: 690,
  fieldTop: 500,
  dockedHeight: 50,
  dockDistance: 144,
};

describe("getKeyboardRevealOffset", () => {
  it("brings the end of the section above the keyboard", () => {
    expect(getKeyboardRevealOffset(page)).toBe(290);
  });

  it("keeps the focused field below the header when the section is too tall", () => {
    expect(getKeyboardRevealOffset({ ...page, fieldTop: 300 })).toBe(250);
  });

  it("uncovers a field that is already behind the header", () => {
    expect(getKeyboardRevealOffset({ ...page, scrollY: 480 })).toBe(450);
  });

  it("leaves the page alone when everything is visible", () => {
    expect(getKeyboardRevealOffset({ ...page, keyboardTop: 800 })).toBe(0);
    expect(getKeyboardRevealOffset({ ...page, scrollY: 300 })).toBe(300);
  });

  it("never rests with the header half docked", () => {
    expect(getKeyboardRevealOffset({ ...page, keyboardTop: 650 })).toBe(144);
  });
});
