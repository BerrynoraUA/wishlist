import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const css = readFileSync(new URL("../global.css", import.meta.url), "utf8");
const themes = [...css.matchAll(/@variant ([\w-]+) \{/g)].map(([, name]) => name);

const LABEL_PAIRS = [
  ["brand", "brand-lighter"],
  ["buy", "buy-bg"],
  ["success", "success-bg"],
  ["destructive", "danger-bg"],
  ["primary-foreground", "primary"],
  ["brand-button-foreground", "brand-button"],
  ["buy-button-foreground", "buy-fill"],
  ["success-button-foreground", "success-fill"],
  ["primary-foreground", "danger-fill"],
] as const;

const SOLID_FILL_TOKENS = ["primary", "danger-fill"] as const;

function readTokens(block: string) {
  return new Map(
    [...block.matchAll(/--([\w-]+):\s*([^;]+);/g)].map(([, name, value]) => [name, value]),
  );
}

function luminance(oklch: string) {
  const match = oklch.match(/^oklch\(([\d.]+) ([\d.]+) ([\d.]+)\)$/);
  if (!match) throw new Error(`Expected an opaque oklch color, got "${oklch}"`);

  const [lightness, chroma, hue] = match.slice(1).map(Number);
  const a = chroma * Math.cos((hue * Math.PI) / 180);
  const b = chroma * Math.sin((hue * Math.PI) / 180);
  const l = (lightness + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (lightness - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (lightness - 0.0894841775 * a - 1.291485548 * b) ** 3;
  const clamp = (channel: number) => Math.min(1, Math.max(0, channel));

  return (
    0.2126 * clamp(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s) +
    0.7152 * clamp(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s) +
    0.0722 * clamp(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s)
  );
}

describe.each(themes)("%s button contrast", (theme) => {
  const shared = readTokens(css.slice(0, css.indexOf("@variant light {")));
  const start = css.indexOf(`@variant ${theme} {`);
  const next = css.indexOf("@variant ", start + 1);
  const tokens = readTokens(css.slice(start, next === -1 ? undefined : next));

  function resolve(name: string): string {
    const value = tokens.get(name) ?? shared.get(name);
    if (!value) throw new Error(`Missing --${name} in ${theme}`);
    const reference = value.match(/^var\(--([\w-]+)\)$/);
    return reference ? resolve(reference[1]) : value;
  }

  it.each(LABEL_PAIRS)("%s on %s meets WCAG AA", (text, background) => {
    const [darker, lighter] = [text, background]
      .map((name) => luminance(resolve(`color-${name}`)))
      .sort((x, y) => x - y);

    expect((lighter + 0.05) / (darker + 0.05)).toBeGreaterThanOrEqual(4.5);
  });

  it("uses a white label on solid buttons", () => {
    expect(resolve("color-primary-foreground")).toBe("oklch(1 0 0)");
  });

  it.each(SOLID_FILL_TOKENS)("%s separates cleanly from card-bg", (fill) => {
    const [darker, lighter] = [fill, "card-bg"]
      .map((name) => luminance(resolve(`color-${name}`)))
      .sort((x, y) => x - y);

    expect((lighter + 0.05) / (darker + 0.05)).toBeGreaterThanOrEqual(3);
  });
});
