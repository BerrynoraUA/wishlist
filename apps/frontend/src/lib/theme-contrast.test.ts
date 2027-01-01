import { describe, expect, it } from "vitest";
import { getAccentInlineStyles } from "./theme";

const LABEL_PAIRS = [
  ["--color-on-brand", "--color-brand-solid"],
  ["--color-on-brand", "--color-brand-dark"],
  ["--color-brand", "--color-brand-lighter"],
  ["--color-brand-button-foreground", "--color-brand-button"],
] as const;

const combinations = [0, 1, 2, 3, 4].flatMap((accent) =>
  (["light", "dark"] as const).map((theme) => ({ accent, theme })),
);

function luminance(hex: string) {
  const [r, g, b] = [1, 3, 5].map((start) => {
    const channel = parseInt(hex.slice(start, start + 2), 16) / 255;
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

describe.each(combinations)("accent $accent in $theme", ({ accent, theme }) => {
  const styles = getAccentInlineStyles(accent, theme);

  it.each(LABEL_PAIRS)("%s on %s meets WCAG AA", (text, background) => {
    const [darker, lighter] = [text, background]
      .map((name) => luminance(styles[name]))
      .sort((x, y) => x - y);

    expect((lighter + 0.05) / (darker + 0.05)).toBeGreaterThanOrEqual(4.5);
  });
});
