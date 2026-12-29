import { fileURLToPath } from "node:url";

import sharp from "sharp";

import { SHOWCASE_COPY, type ShowcaseLocale } from "./showcase-copy.ts";
import { normalizeStorePng, readPngMetadata } from "./showcase-images.ts";
import type {
  ShowcaseAppearance,
  ShowcaseCameraCutout,
  ShowcaseFrameConfig,
  ShowcaseScene,
  ShowcaseStoreAssetSpec,
} from "./showcase.config.ts";

const TREATMENTS = {
  wishlists: {
    paper: "#AF1E60",
    stage: "#F9B8D7",
    ribbon: "#FFFFFF",
    ink: "#FFFFFF",
    emphasis: "#FFE0EE",
    width: 0.87,
  },
  "item-link": {
    paper: "#FFF4EB",
    stage: "#EFCCAD",
    ribbon: "#FFF4EB",
    ink: "#311720",
    emphasis: "#8C2250",
    width: null,
  },
  discover: {
    paper: "#F4EAFF",
    stage: "#DCC8F0",
    ribbon: "#FFFFFF",
    ink: "#311720",
    emphasis: "#713277",
    width: 0.89,
  },
  wishlist: {
    paper: "#FFF0F6",
    stage: "#F5CADB",
    ribbon: "#FFFFFF",
    ink: "#311720",
    emphasis: "#8C2250",
    width: null,
  },
  share: {
    paper: "#F7F1FF",
    stage: "#D5C7ED",
    ribbon: "#F7F1FF",
    ink: "#311720",
    emphasis: "#713277",
    width: null,
  },
  "secret-santa-event": {
    paper: "#631D42",
    stage: "#B5527F",
    ribbon: "#FFBBD6",
    ink: "#FFFFFF",
    emphasis: "#FFD4E5",
    width: 0.84,
  },
} satisfies Record<
  ShowcaseScene,
  {
    paper: string;
    stage: string;
    ribbon: string;
    ink: string;
    emphasis: string;
    width: number | null;
  }
>;

const PHONE_ANGLES: Partial<Record<ShowcaseScene, number>> = {
  "item-link": -7,
};

const STICKERS = {
  wishlists: null,
  "item-link": "M11 16l5-5a5 5 0 017 7l-4 4m-3-6-5 5a5 5 0 01-7-7l4-4",
  discover: "M5 8h20v16H5zM3 8h24V4H3zM15 4v20m-5-7 3 3 6-7",
  wishlist: "M15 25S3 18 3 10a6 6 0 0112-1 6 6 0 0112 1c0 8-12 15-12 15z",
  share: "M15 20V3m-6 6 6-6 6 6M6 14H3v12h24V14h-3",
  "secret-santa-event": null,
} satisfies Record<ShowcaseScene, string | null>;

export interface FrameLayout {
  readonly width: number;
  readonly height: number;
  /** Everything tuned in pixels is multiplied by this, so a design holds at every slot. */
  readonly scale: number;
  readonly headlineFontSize: number;
  readonly headlineLineHeight: number;
  readonly headlineBaseline: number;
  readonly deviceX: number;
  readonly deviceY: number;
  readonly deviceWidth: number;
  readonly deviceHeight: number;
  readonly screenX: number;
  readonly screenY: number;
  readonly screenWidth: number;
  readonly screenHeight: number;
  readonly cornerRadius: number;
  readonly screenCornerRadius: number;
  readonly bezel: number;
}

interface DeviceFrameMetrics {
  readonly horizontalInset: number;
  readonly topInset: number;
  readonly bottomInset: number;
  readonly cornerRadius: number;
  readonly screenCornerRadius: number;
}

function deviceFrameMetrics(store: ShowcaseStoreAssetSpec["store"]): DeviceFrameMetrics {
  return store === "apple"
    ? {
        horizontalInset: 0.024,
        topInset: 0.014,
        bottomInset: 0.014,
        cornerRadius: 0.12,
        screenCornerRadius: 0.096,
      }
    : {
        horizontalInset: 0.027,
        topInset: 0.016,
        bottomInset: 0.016,
        cornerRadius: 0.105,
        screenCornerRadius: 0.082,
      };
}

/** The slot the treatment was drawn against; every pixel value below is relative to it. */
const REFERENCE_WIDTH = 1080;

export function computeFrameLayout(
  spec: Pick<ShowcaseStoreAssetSpec, "store" | "width" | "height">,
  headlineLines: number,
  detailWidth: number | null = null,
  screenAspect = spec.height / spec.width,
  phoneAngle = 0,
): FrameLayout {
  const { width, height } = spec;
  const metrics = deviceFrameMetrics(spec.store);
  const scale = width / REFERENCE_WIDTH;
  const margin = Math.round(width * 0.037);
  const bottomMargin = Math.round(height * 0.023);
  const bezel = Math.max(3, Math.round(width * 0.004));
  const headlineFontSize = Math.round(width * 0.1);
  const headlineLineHeight = Math.round(headlineFontSize * 1.06);
  const headlineBaseline = Math.round(width * 0.165);
  const deviceTop =
    headlineBaseline +
    headlineLineHeight * (headlineLines - 1) +
    Math.round(headlineFontSize * 0.28) +
    Math.round(width * 0.055);
  const maxDeviceWidth = width - margin * 2;
  const maxDeviceHeight = height - deviceTop - bottomMargin;
  const deviceAspect =
    (screenAspect * (1 - metrics.horizontalInset * 2)) /
    (1 - metrics.topInset - metrics.bottomInset);
  const radians = (Math.abs(phoneAngle) * Math.PI) / 180;
  const rotatedWidth = Math.cos(radians) + deviceAspect * Math.sin(radians);
  const rotatedHeight = Math.sin(radians) + deviceAspect * Math.cos(radians);
  const deviceWidth = Math.round(
    detailWidth === null
      ? Math.min(maxDeviceWidth / rotatedWidth, maxDeviceHeight / rotatedHeight)
      : width * detailWidth,
  );
  const deviceHeight = Math.round(deviceWidth * deviceAspect);
  const deviceX = Math.round((width - deviceWidth) / 2);
  const deviceY = deviceTop + Math.max(0, Math.round((maxDeviceHeight - deviceHeight) / 2));
  const screenX = deviceX + Math.round(deviceWidth * metrics.horizontalInset);
  const screenY = deviceY + Math.round(deviceHeight * metrics.topInset);
  const screenWidth = deviceWidth - (screenX - deviceX) * 2;
  const screenHeight =
    deviceHeight -
    Math.round(deviceHeight * metrics.topInset) -
    Math.round(deviceHeight * metrics.bottomInset);

  return {
    width,
    height,
    scale,
    headlineFontSize,
    headlineLineHeight,
    headlineBaseline,
    deviceX,
    deviceY,
    deviceWidth,
    deviceHeight,
    screenX,
    screenY,
    screenWidth,
    screenHeight,
    cornerRadius: Math.round(deviceWidth * metrics.cornerRadius),
    screenCornerRadius: Math.round(deviceWidth * metrics.screenCornerRadius),
    bezel,
  };
}

function escapeXml(value: string): string {
  return value.replace(
    /[&<>"']/gu,
    (character) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" })[character] ??
      character,
  );
}

/** Rough advance width. Good enough to auto-fit a bold headline without crowding side margins. */
function measure(text: string, size: number, factor = 0.64): number {
  return text.length * size * factor;
}

/** Shrinks a headline that would otherwise run past the margins — a translated one will. */
export function fitFontSize(lines: readonly string[], maxWidth: number, preferred: number): number {
  const widest = Math.max(...lines.map((line) => measure(line, preferred)));
  return widest <= maxWidth ? preferred : Math.floor((preferred * maxWidth) / widest);
}

/** sharp refuses composites that fall outside the base, so clip first. */
async function clip(
  image: Buffer,
  left: number,
  top: number,
  layout: FrameLayout,
): Promise<sharp.OverlayOptions | null> {
  const meta = await sharp(image).metadata();
  const sourceLeft = Math.max(0, -left);
  const sourceTop = Math.max(0, -top);
  const width = Math.min((meta.width ?? 0) - sourceLeft, layout.width - Math.max(0, left));
  const height = Math.min((meta.height ?? 0) - sourceTop, layout.height - Math.max(0, top));
  if (width <= 0 || height <= 0) return null;

  const needsCrop =
    sourceLeft > 0 || sourceTop > 0 || width !== meta.width || height !== meta.height;
  const input = needsCrop
    ? await sharp(image)
        .extract({ left: sourceLeft, top: sourceTop, width, height })
        .png()
        .toBuffer()
    : image;
  return { input, left: Math.max(0, left), top: Math.max(0, top) };
}

interface ShadowOptions {
  readonly blur: number;
  readonly opacity: number;
  readonly dy: number;
  readonly color?: sharp.Color;
}

/**
 * librsvg ignores feGaussianBlur, so shadows are the subject's own alpha channel — padded,
 * blurred and tinted — rather than an SVG filter.
 */
async function shadowFor(
  image: Buffer,
  left: number,
  top: number,
  layout: FrameLayout,
  options: ShadowOptions,
): Promise<sharp.OverlayOptions | null> {
  const blur = options.blur;
  const pad = Math.ceil(blur * 3);
  const meta = await sharp(image).metadata();
  const width = (meta.width ?? 0) + pad * 2;
  const height = (meta.height ?? 0) + pad * 2;

  const padded = await sharp(image)
    .ensureAlpha()
    .extend({
      top: pad,
      bottom: pad,
      left: pad,
      right: pad,
      background: { r: 0, g: 0, b: 0, alpha: 0 },
    })
    .png()
    .toBuffer();
  const mask = await sharp(padded)
    .extractChannel(3)
    .blur(blur)
    .linear(options.opacity, 0)
    .png()
    .toBuffer();
  const layer = await sharp({
    create: { width, height, channels: 3, background: options.color ?? "#3B0B22" },
  })
    .joinChannel(mask)
    .png()
    .toBuffer();

  return clip(layer, left - pad, top - pad + options.dy, layout);
}

function buildFrameBackgroundSvg(
  layout: FrameLayout,
  headline: readonly string[],
  appearance: ShowcaseAppearance,
  frames: ShowcaseFrameConfig,
  scene: ShowcaseScene,
  phoneAngle: number,
  pairedLink: boolean,
): string {
  const treatment = TREATMENTS[scene];
  const dark = appearance === "dark";
  const { width, height, scale } = layout;
  const x = width / 2;
  const paper = dark ? "#27121F" : treatment.paper;
  const stage = dark ? "#4A223B" : treatment.stage;
  const ribbon = dark ? "#F99ACB" : treatment.ribbon;
  const ink = dark ? "#FFF5FA" : treatment.ink;
  const emphasis = dark ? "#FBA9D1" : treatment.emphasis;
  const size = fitFontSize(headline, width - 122 * scale, layout.headlineFontSize);
  const lineHeight = Math.round(size * 1.11);
  const tilt = scene === "item-link" || scene === "wishlist" ? 3 : -3;
  const stageTop = Math.round(layout.deviceY + width * 0.19);
  const backing = phoneAngle
    ? `<g transform="rotate(${-phoneAngle * 1.9} ${x} ${layout.deviceY + layout.deviceHeight / 2})">
      <rect x="${layout.deviceX - 14 * scale}" y="${layout.deviceY + 114 * scale}" width="${layout.deviceWidth + 28 * scale}" height="${layout.deviceHeight - 170 * scale}" rx="${layout.cornerRadius}" fill="${ribbon}" opacity=".57" />
      <rect x="${layout.deviceX + 6 * scale}" y="${layout.deviceY + 134 * scale}" width="${layout.deviceWidth - 12 * scale}" height="${layout.deviceHeight - 210 * scale}" rx="${layout.cornerRadius}" fill="none" stroke="${emphasis}" stroke-opacity=".38" stroke-width="${2 * scale}" />
      <path d="M${layout.deviceX + 16 * scale} ${layout.deviceY + layout.deviceHeight - 108 * scale} h${layout.deviceWidth - 32 * scale}" stroke="${emphasis}" stroke-opacity=".52" stroke-width="${2 * scale}" stroke-dasharray="${5 * scale} ${8 * scale}" />
    </g>`
    : "";
  const linkDetails = pairedLink
    ? `<g transform="translate(${width * 0.82} ${height * 0.68}) scale(${scale}) rotate(-13)" fill="none" stroke="${emphasis}" opacity=".28" stroke-width="2.5">
      <path d="M-51 -34 H10 L43 0 10 34 H-51 Q-58 34-58 27 V-27 Q-58-34-51-34Z" />
      <circle cx="23" cy="0" r="5" />
      <path d="M28 0 C84 3 89-58 46-54" stroke-dasharray="4 7" stroke-linecap="round" />
    </g>`
    : "";
  const text = headline
    .map((line, index) => {
      const first = index === 0;
      const family = first ? frames.headlineFontFamily : "Georgia, DejaVu Serif, serif";
      const y = layout.headlineBaseline + index * lineHeight;
      const transform = first ? "" : ` transform="rotate(${tilt} ${x} ${y - size * 0.3})"`;
      return `<text${transform} x="${x}" y="${y}" text-anchor="middle" font-family="${escapeXml(family)}" font-size="${size}" font-weight="${first ? 800 : 700}" font-style="${first ? "normal" : "italic"}" letter-spacing="${-1.6 * scale}" fill="${first ? ink : emphasis}">${escapeXml(line)}</text>`;
    })
    .join("\n  ");

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">
  <defs>
    <linearGradient id="stage" x2="0.9" y2="1">
      <stop stop-color="${stage}" />
      <stop offset="1" stop-color="${paper}" />
    </linearGradient>
  </defs>
  <rect width="${width}" height="${height}" fill="${paper}" />
  <path d="M0 ${stageTop + width * 0.14} Q${width * 0.72} ${stageTop - width * 0.24} ${width} ${stageTop} V${height} H0Z" fill="url(#stage)" />
  <g transform="translate(0 ${stageTop}) scale(${scale})" fill="none" stroke="${ribbon}" stroke-linecap="round">
    <path d="M-90 492 C210 520 254 52 114 54 C-33 56 113 405 408 485 S923 472 1172 642" stroke-width="57" opacity=".55" />
    <path d="M-90 480 C205 508 240 72 114 67 C-16 62 114 393 412 472 S924 461 1172 628" stroke-width="2" opacity=".85" />
    <path d="M992 184v65m-32-32h64M66 712v50m-25-25h50" stroke-width="4" opacity=".8" />
  </g>
  <g transform="scale(${scale})" fill="${emphasis}">
    <path d="M66 303q4 24 24 28-20 4-24 28-4-24-24-28 20-4 24-28z" opacity=".8"/>
    <path d="M1023 60q4 17 20 21-16 4-20 21-4-17-20-21 16-4 20-21z" opacity=".9"/>
    <circle cx="1041" cy="109" r="4" opacity=".75"/>
  </g>
  ${backing}
  ${linkDetails}
  ${text}
</svg>`;
}

/** The phone body, on its own layer so a real blurred shadow can go underneath it. */
export function buildDeviceBodySvg(layout: FrameLayout, appearance: ShowcaseAppearance): string {
  const bodyFill = appearance === "dark" ? "#111113" : "#1C1C1E";
  const bodyStroke = appearance === "dark" ? "#4B4B50" : "#66666B";
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${layout.width}" height="${layout.height}">
  <rect x="${layout.deviceX}" y="${layout.deviceY}" width="${layout.deviceWidth}" height="${layout.deviceHeight}" rx="${layout.cornerRadius}" fill="${bodyFill}" stroke="${bodyStroke}" stroke-width="${layout.bezel}" />
</svg>`;
}

/** The notch the pre-Dynamic Island iPhones have: a bar hanging from the top edge. */
function notchSvg(layout: FrameLayout): string {
  const width = layout.screenWidth * 0.378;
  const height = layout.screenHeight * 0.0356;
  const radius = height * 0.62;
  const fillet = height * 0.22;
  const left = layout.screenX + (layout.screenWidth - width) / 2;
  const right = left + width;
  // Starts inside the bezel so no sliver of screen shows above the bar.
  const top = layout.screenY - layout.bezel;
  const bottom = layout.screenY + height;
  const path = [
    `M${left - fillet} ${top}`,
    `L${left - fillet} ${layout.screenY}`,
    `Q${left} ${layout.screenY} ${left} ${layout.screenY + fillet}`,
    `L${left} ${bottom - radius}`,
    `Q${left} ${bottom} ${left + radius} ${bottom}`,
    `L${right - radius} ${bottom}`,
    `Q${right} ${bottom} ${right} ${bottom - radius}`,
    `L${right} ${layout.screenY + fillet}`,
    `Q${right} ${layout.screenY} ${right + fillet} ${layout.screenY}`,
    `L${right + fillet} ${top}Z`,
  ].join("");
  return `<path d="${path}" fill="#050506" />`;
}

export function buildDeviceOverlaySvg(layout: FrameLayout, cutout: ShowcaseCameraCutout): string {
  const screenOutline = `<rect x="${layout.screenX}" y="${layout.screenY}" width="${layout.screenWidth}" height="${layout.screenHeight}" rx="${layout.screenCornerRadius}" fill="none" stroke="#08080A" stroke-width="${layout.bezel}" />`;
  const buttonWidth = Math.max(3, Math.round(layout.deviceWidth * 0.009));
  const buttonRadius = Math.max(2, Math.round(buttonWidth / 2));

  if (cutout !== "punch-hole") {
    const islandWidth = Math.round(layout.screenWidth * 0.27);
    const islandHeight = Math.round(layout.screenHeight * 0.027);
    const islandX = Math.round(layout.screenX + (layout.screenWidth - islandWidth) / 2);
    const islandY = Math.round(layout.screenY + layout.screenHeight * 0.012);
    const sideX = layout.deviceX - Math.round(buttonWidth * 0.55);
    const powerX = layout.deviceX + layout.deviceWidth - Math.round(buttonWidth * 0.45);

    return `<svg xmlns="http://www.w3.org/2000/svg" width="${layout.width}" height="${layout.height}">
  ${screenOutline}
  <rect x="${sideX}" y="${Math.round(layout.deviceY + layout.deviceHeight * 0.2)}" width="${buttonWidth}" height="${Math.round(layout.deviceHeight * 0.035)}" rx="${buttonRadius}" fill="#343438" />
  <rect x="${sideX}" y="${Math.round(layout.deviceY + layout.deviceHeight * 0.29)}" width="${buttonWidth}" height="${Math.round(layout.deviceHeight * 0.07)}" rx="${buttonRadius}" fill="#343438" />
  <rect x="${sideX}" y="${Math.round(layout.deviceY + layout.deviceHeight * 0.39)}" width="${buttonWidth}" height="${Math.round(layout.deviceHeight * 0.07)}" rx="${buttonRadius}" fill="#343438" />
  <rect x="${powerX}" y="${Math.round(layout.deviceY + layout.deviceHeight * 0.3)}" width="${buttonWidth}" height="${Math.round(layout.deviceHeight * 0.11)}" rx="${buttonRadius}" fill="#343438" />
  ${
    cutout === "notch"
      ? notchSvg(layout)
      : `<rect x="${islandX}" y="${islandY}" width="${islandWidth}" height="${islandHeight}" rx="${Math.round(islandHeight / 2)}" fill="#050506" />
  <circle cx="${Math.round(islandX + islandWidth * 0.82)}" cy="${Math.round(islandY + islandHeight / 2)}" r="${Math.max(2, Math.round(islandHeight * 0.16))}" fill="#151D2B" />`
  }
</svg>`;
  }

  const cameraRadius = Math.max(4, Math.round(layout.screenWidth * 0.014));
  const cameraY = Math.round(layout.screenY + layout.screenHeight * 0.018);
  const powerX = layout.deviceX + layout.deviceWidth - Math.round(buttonWidth * 0.45);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${layout.width}" height="${layout.height}">
  ${screenOutline}
  <rect x="${powerX}" y="${Math.round(layout.deviceY + layout.deviceHeight * 0.34)}" width="${buttonWidth}" height="${Math.round(layout.deviceHeight * 0.09)}" rx="${buttonRadius}" fill="#343438" />
  <rect x="${powerX}" y="${Math.round(layout.deviceY + layout.deviceHeight * 0.23)}" width="${buttonWidth}" height="${Math.round(layout.deviceHeight * 0.075)}" rx="${buttonRadius}" fill="#343438" />
  <circle cx="${Math.round(layout.screenX + layout.screenWidth / 2)}" cy="${cameraY}" r="${cameraRadius}" fill="#050506" />
  <circle cx="${Math.round(layout.screenX + layout.screenWidth / 2)}" cy="${cameraY}" r="${Math.max(2, Math.round(cameraRadius * 0.38))}" fill="#172033" />
</svg>`;
}

function roundedMaskSvg(width: number, height: number, radius: number): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><rect width="${width}" height="${height}" rx="${radius}" fill="#fff"/></svg>`;
}

async function sceneSticker(
  layout: FrameLayout,
  scene: ShowcaseScene,
  paired: boolean,
): Promise<sharp.OverlayOptions | null> {
  const scale = layout.scale;
  const right = scene === "item-link" ? paired : scene !== "discover";
  const path = STICKERS[scene];
  const size = Math.round(128 * scale);
  const top = Math.round(layout.deviceY + scale * (path ? 190 : -37));
  const inset = Math.round(14 * scale);
  const { data: item, info } = path
    ? await sharp(
        Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 128 128">
      <g transform="rotate(${right ? 13 : -13} 64 64)">
        <rect x="14" y="21" width="104" height="99" rx="26" fill="#42152B" opacity=".24"/>
        <rect x="11" y="14" width="104" height="99" rx="26" fill="#FFF8F5" stroke="#E9B8CB" stroke-width="2"/>
        <path transform="translate(32 34) scale(2.1)" d="${path}" fill="none" stroke="#9A2961" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>
      </g>
    </svg>`),
      )
        .png()
        .toBuffer({ resolveWithObject: true })
    : await sharp(
        fileURLToPath(
          new URL(
            `../../packages/mascot/source/${scene === "wishlists" ? "gift-in-hands" : "santa-sack"}.webp`,
            import.meta.url,
          ),
        ),
      )
        .trim()
        .resize({ width: size, height: size, fit: "inside" })
        .rotate(9, { background: "#00000000" })
        .png()
        .toBuffer({ resolveWithObject: true });

  const left = right ? layout.width - info.width - inset : inset;
  return clip(item, left, top, layout);
}

async function renderPhone(
  screenshot: Uint8Array,
  appearance: ShowcaseAppearance,
  cutout: ShowcaseCameraCutout,
  layout: FrameLayout,
  phoneAngle: number,
) {
  const screen = await sharp(Buffer.from(screenshot))
    .resize(layout.screenWidth, layout.screenHeight, {
      fit: "contain",
      background: appearance === "dark" ? "#000000" : "#FFFFFF",
    })
    .composite([
      {
        input: Buffer.from(
          roundedMaskSvg(layout.screenWidth, layout.screenHeight, layout.screenCornerRadius),
        ),
        blend: "dest-in",
      },
    ])
    .png()
    .toBuffer();

  const visibleScreen = await clip(screen, layout.screenX, layout.screenY, layout);
  const phoneLayers = [
    { input: Buffer.from(buildDeviceBodySvg(layout, appearance)), left: 0, top: 0 },
    ...(visibleScreen ? [visibleScreen] : []),
    { input: Buffer.from(buildDeviceOverlaySvg(layout, cutout)), left: 0, top: 0 },
  ];
  const phone = await sharp({
    create: { width: layout.width, height: layout.height, channels: 4, background: "#00000000" },
  })
    .composite(phoneLayers)
    .png()
    .toBuffer();

  let phoneImage = phone;
  let left = 0;
  let top = 0;
  if (phoneAngle) {
    const { data: trimmed, info: original } = await sharp(phone)
      .trim()
      .png()
      .toBuffer({ resolveWithObject: true });
    const { data, info } = await sharp(trimmed)
      .rotate(phoneAngle, { background: "#00000000" })
      .png()
      .toBuffer({ resolveWithObject: true });
    phoneImage = data;
    left = Math.round(-(original.trimOffsetLeft ?? 0) + (original.width - info.width) / 2);
    top = Math.round(-(original.trimOffsetTop ?? 0) + (original.height - info.height) / 2);
  }

  return { image: phoneImage, left, top };
}

export async function renderFramedScreenshot(options: {
  readonly openingLink?: Uint8Array;
  readonly screenshot: Uint8Array;
  readonly spec: ShowcaseStoreAssetSpec;
  readonly appearance: ShowcaseAppearance;
  readonly scene: ShowcaseScene;
  readonly locale?: ShowcaseLocale;
  readonly cutout: ShowcaseCameraCutout;
  readonly frames: ShowcaseFrameConfig;
}): Promise<Buffer> {
  const headline = SHOWCASE_COPY[options.locale ?? "en"].headlines[options.scene];
  const source = readPngMetadata(options.screenshot);
  const isOpeningLead = options.scene === "wishlists";
  const openingLink =
    isOpeningLead || options.scene === "item-link" ? options.openingLink : undefined;
  const phoneAngle = PHONE_ANGLES[options.scene] ?? 0;
  const layout = computeFrameLayout(
    options.spec,
    headline.length,
    openingLink && isOpeningLead ? 0.73 : TREATMENTS[options.scene].width,
    source.height / source.width,
    phoneAngle,
  );

  const phones = [];
  if (!openingLink || isOpeningLead) {
    const phone = await renderPhone(
      options.screenshot,
      options.appearance,
      options.cutout,
      layout,
      phoneAngle,
    );
    phones.push({
      ...phone,
      left: phone.left - (openingLink ? Math.round(layout.width * 0.071) : 0),
    });
  }
  if (openingLink) {
    const link = readPngMetadata(openingLink);
    const sharedLayout = computeFrameLayout(options.spec, 2, null, link.height / link.width, 22);
    const shared = await renderPhone(
      openingLink,
      options.appearance,
      options.cutout,
      sharedLayout,
      22,
    );
    phones.push({
      ...shared,
      left: shared.left + Math.round(layout.width * (isOpeningLead ? 0.79 : -0.21)),
    });
  }

  const layers: sharp.OverlayOptions[] = [];
  for (const phone of phones) {
    const shadow = await shadowFor(phone.image, phone.left, phone.top, layout, {
      blur: 32 * layout.scale,
      opacity: 0.28,
      dy: Math.round(24 * layout.scale),
      color: options.appearance === "dark" ? "#000000" : "#3B0B22",
    });
    const visible = await clip(phone.image, phone.left, phone.top, layout);
    if (shadow) layers.push(shadow);
    if (visible) layers.push(visible);
  }

  const sticker = await sceneSticker(layout, options.scene, Boolean(openingLink));
  if (sticker) layers.push(sticker);

  const framed = await sharp(
    Buffer.from(
      buildFrameBackgroundSvg(
        layout,
        headline,
        options.appearance,
        options.frames,
        options.scene,
        openingLink ? 0 : phoneAngle,
        Boolean(openingLink && !isOpeningLead),
      ),
    ),
  )
    .composite(layers)
    .flatten({ background: options.frames.background[options.appearance][0] })
    .png()
    .toBuffer();

  return normalizeStorePng(framed);
}
