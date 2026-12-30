import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { PNG } from "pngjs";
import sharp from "sharp";

import { localizeShowcaseString } from "../../packages/backend/supabase/showcase/localization.ts";
import { ALL_SHOWCASE_LOCALES, SHOWCASE_COPY, type ShowcaseLocale } from "./showcase-copy.ts";
import { validateStoreAsset } from "./showcase-images.ts";
import config, { type ShowcaseScene, type ShowcaseStoreAssetSpec } from "./showcase.config.ts";
import { showcaseCaptureDirectory } from "./showcase.ts";

const require = createRequire(import.meta.url);
const { APP_LOCALES } = require("../../apps/native/store/listings.js") as {
  readonly APP_LOCALES: readonly string[];
};

export const EXPECTED_FRAMED_FILES = [
  "01-wishlists-hero-left.png",
  "02-wishlists-hero-right.png",
  "03-item-link.png",
  "04-discover.png",
  "05-wishlist.png",
  "06-secret-santa-event.png",
] as const;

const REQUIRED_RECORD_KEYS = [
  "Birthday",
  "A few ideas — no pressure 🙂",
  "For the flat",
  "Reading upgrades",
  "Housewarming",
  "Family Secret Santa",
  "Fujifilm Instax Mini 12 Camera",
  "Owala FreeSip Water Bottle (32 oz)",
  "Giant Tortilla Burrito Blanket",
  "Marshall Emberton II Speaker",
  "Squishy Lying Duck Night Light",
  "Dash Mini Waffle Maker",
  "Potted Monstera in Ceramic Planter",
] as const;

const GALLERY_SCENES: readonly ShowcaseScene[] = [
  "wishlists",
  "item-link",
  "discover",
  "wishlist",
  "secret-santa-event",
];

export interface ReviewFinding {
  readonly severity: "error" | "warning";
  readonly category: "translation" | "asset" | "seam";
  readonly locale: string;
  readonly platform?: "apple" | "google-play";
  readonly message: string;
}

export interface ReviewManifest {
  readonly generatedAt: string;
  readonly platforms: readonly ("apple" | "google-play")[];
  readonly locales: readonly string[];
  readonly findings: readonly ReviewFinding[];
  readonly sheets: readonly {
    readonly platform: "apple" | "google-play";
    readonly path: string;
    readonly locales: readonly string[];
  }[];
}

export function auditShowcaseTranslations(
  locales: readonly string[] = ALL_SHOWCASE_LOCALES,
): ReviewFinding[] {
  const findings: ReviewFinding[] = [];
  const english = SHOWCASE_COPY.en;

  const missingFromCopy = APP_LOCALES.filter((locale) => !(locale in SHOWCASE_COPY));
  for (const locale of missingFromCopy) {
    findings.push({
      severity: "error",
      category: "translation",
      locale,
      message: `Locale "${locale}" is in apps/native/store/listings.js but missing from SHOWCASE_COPY.`,
    });
  }

  for (const locale of locales) {
    if (!(locale in SHOWCASE_COPY)) {
      findings.push({
        severity: "error",
        category: "translation",
        locale,
        message: `Locale "${locale}" is missing from SHOWCASE_COPY.`,
      });
      continue;
    }
    if (locale === "en") continue;

    const copy = SHOWCASE_COPY[locale as ShowcaseLocale];
    for (const scene of GALLERY_SCENES) {
      const [line1, line2] = copy.headlines[scene];
      const [en1, en2] = english.headlines[scene];
      if (!line1.trim() || !line2.trim()) {
        findings.push({
          severity: "error",
          category: "translation",
          locale,
          message: `Empty headline line for scene "${scene}".`,
        });
      }
      if (line1 === en1 && line2 === en2) {
        findings.push({
          severity: "error",
          category: "translation",
          locale,
          message: `Headline for scene "${scene}" is untranslated (matches English).`,
        });
      }
    }

    if (copy.heroRight[0] === english.heroRight[0] && copy.heroRight[1] === english.heroRight[1]) {
      findings.push({
        severity: "error",
        category: "translation",
        locale,
        message: "Diagonal heroRight headline is untranslated (matches English).",
      });
    }

    if (copy.heroReserved === english.heroReserved) {
      findings.push({
        severity: "error",
        category: "translation",
        locale,
        message: `heroReserved badge "${copy.heroReserved}" is untranslated (matches English).`,
      });
    }

    for (const key of REQUIRED_RECORD_KEYS) {
      const translated = localizeShowcaseString(key, locale);
      if (translated === key) {
        findings.push({
          severity: "error",
          category: "translation",
          locale,
          message: `Showcase record "${key}" is untranslated for locale "${locale}".`,
        });
      }
    }
  }

  return findings;
}

export function measureSeamMeanDiff(leftPng: Uint8Array, rightPng: Uint8Array): number {
  const left = PNG.sync.read(Buffer.from(leftPng));
  const right = PNG.sync.read(Buffer.from(rightPng));
  if (left.height !== right.height) {
    return Number.POSITIVE_INFINITY;
  }

  let totalDiff = 0;
  const xLeft = left.width - 1;
  for (let y = 0; y < left.height; y += 1) {
    const li = (y * left.width + xLeft) * 4;
    const ri = y * right.width * 4;
    totalDiff +=
      Math.abs((left.data[li] ?? 0) - (right.data[ri] ?? 0)) +
      Math.abs((left.data[li + 1] ?? 0) - (right.data[ri + 1] ?? 0)) +
      Math.abs((left.data[li + 2] ?? 0) - (right.data[ri + 2] ?? 0));
  }
  return totalDiff / (left.height * 3);
}

function deviceForPlatform(platform: "apple" | "google-play") {
  const deviceId = platform === "apple" ? "iphone-6.9" : "pixel";
  const device = config.devices.find((entry) => entry.id === deviceId);
  if (!device) {
    throw new Error(`Configured showcase device "${deviceId}" not found.`);
  }
  return device;
}

export async function auditFramedGallery(options: {
  readonly platforms: readonly ("apple" | "google-play")[];
  readonly locales: readonly string[];
  readonly framesRoot?: string;
}): Promise<ReviewFinding[]> {
  const findings: ReviewFinding[] = [];
  const framesRoot = options.framesRoot ?? config.frames.outputDirectory;

  for (const platform of options.platforms) {
    const device = deviceForPlatform(platform);
    const spec: ShowcaseStoreAssetSpec = device.storeAsset;

    for (const locale of options.locales) {
      const dir = showcaseCaptureDirectory(framesRoot, {
        device,
        locale: locale as ShowcaseLocale,
        appearance: "light",
      });

      let entries: string[];
      try {
        entries = (await readdir(dir)).filter((name) => name.endsWith(".png")).sort();
      } catch {
        findings.push({
          severity: "error",
          category: "asset",
          platform,
          locale,
          message: `Missing framed directory: ${dir}`,
        });
        continue;
      }

      const missing = EXPECTED_FRAMED_FILES.filter((file) => !entries.includes(file));
      if (missing.length > 0) {
        findings.push({
          severity: "error",
          category: "asset",
          platform,
          locale,
          message: `Missing framed files in ${dir}: ${missing.join(", ")}`,
        });
        continue;
      }

      const buffers = new Map<string, Buffer>();
      for (const file of EXPECTED_FRAMED_FILES) {
        const fullPath = path.join(dir, file);
        const bytes = await readFile(fullPath);
        buffers.set(file, bytes);
        try {
          validateStoreAsset(spec, bytes, fullPath);
        } catch (error) {
          findings.push({
            severity: "error",
            category: "asset",
            platform,
            locale,
            message: error instanceof Error ? error.message : String(error),
          });
        }
      }

      const left = buffers.get("01-wishlists-hero-left.png");
      const right = buffers.get("02-wishlists-hero-right.png");
      if (left && right) {
        const diff = measureSeamMeanDiff(left, right);
        if (diff > 14) {
          findings.push({
            severity: "error",
            category: "seam",
            platform,
            locale,
            message: `Diagonal hero seam mismatch (mean RGB diff ${diff.toFixed(1)} > 14).`,
          });
        }
      }
    }
  }

  return findings;
}

function escapeXml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

async function buildReviewContactSheets(options: {
  readonly platforms: readonly ("apple" | "google-play")[];
  readonly locales: readonly string[];
  readonly outputDir: string;
  readonly batchSize?: number;
}): Promise<ReviewManifest["sheets"]> {
  const batchSize = options.batchSize ?? 6;
  const tileWidth = 260;
  const gap = 8;
  const labelHeight = 32;
  const sheets: {
    readonly platform: "apple" | "google-play";
    readonly path: string;
    readonly locales: readonly string[];
  }[] = [];

  await mkdir(options.outputDir, { recursive: true });

  for (const platform of options.platforms) {
    const device = deviceForPlatform(platform);
    const tileHeight = Math.round((tileWidth * device.storeAsset.height) / device.storeAsset.width);
    const rowWidth =
      EXPECTED_FRAMED_FILES.length * tileWidth + (EXPECTED_FRAMED_FILES.length - 1) * gap;
    const rowHeight = labelHeight + tileHeight + 12;

    for (let start = 0; start < options.locales.length; start += batchSize) {
      const batch = options.locales.slice(start, start + batchSize);
      const composites: sharp.OverlayOptions[] = [];

      for (const [rowIndex, locale] of batch.entries()) {
        const dir = showcaseCaptureDirectory(config.frames.outputDirectory, {
          device,
          locale: locale as ShowcaseLocale,
          appearance: "light",
        });
        const y = rowIndex * rowHeight;

        const labelSvg = Buffer.from(
          `<svg xmlns="http://www.w3.org/2000/svg" width="${rowWidth}" height="${labelHeight}">
            <rect width="${rowWidth}" height="${labelHeight}" fill="#F6EEF2" />
            <text x="10" y="22" font-family="Helvetica, Arial, sans-serif" font-size="16" font-weight="700" fill="#301024">${escapeXml(
              `${platform.toUpperCase()} · ${locale} · ${SHOWCASE_COPY[locale as ShowcaseLocale]?.heroReserved ?? ""}`,
            )}</text>
          </svg>`,
        );
        composites.push({ input: labelSvg, left: 0, top: y });

        for (const [colIndex, file] of EXPECTED_FRAMED_FILES.entries()) {
          const filePath = path.join(dir, file);
          try {
            const tile = await sharp(filePath).resize({ width: tileWidth }).toBuffer();
            composites.push({
              input: tile,
              left: colIndex * (tileWidth + gap),
              top: y + labelHeight,
            });
          } catch {
            // Missing or unreadable files are already reported by auditFramedGallery.
          }
        }
      }

      const sheetIndex = Math.floor(start / batchSize) + 1;
      const sheetPath = path.join(
        options.outputDir,
        `${platform}-batch-${String(sheetIndex).padStart(2, "0")}.jpg`,
      );
      await sharp({
        create: {
          width: rowWidth,
          height: batch.length * rowHeight,
          channels: 3,
          background: "#FFFFFF",
        },
      })
        .composite(composites)
        .jpeg({ quality: 86 })
        .toFile(sheetPath);

      sheets.push({ platform, path: sheetPath, locales: batch });
    }
  }

  return sheets;
}

function parseCliArgs(argv: readonly string[]) {
  const platforms = new Set<"apple" | "google-play">();
  const locales: string[] = [];
  let renderSheets = true;

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--platform") {
      const value = argv[++i];
      if (value === "ios" || value === "apple") platforms.add("apple");
      else if (value === "android" || value === "google-play") platforms.add("google-play");
      else if (value === "all") {
        platforms.add("apple");
        platforms.add("google-play");
      } else {
        throw new Error(`Unknown --platform value: ${value ?? ""}`);
      }
    } else if (arg === "--locale") {
      const value = argv[++i];
      if (!value) throw new Error("Missing value for --locale");
      if (value === "all") {
        locales.push(...ALL_SHOWCASE_LOCALES);
      } else {
        locales.push(value);
      }
    } else if (arg === "--no-sheets") {
      renderSheets = false;
    } else {
      throw new Error(`Unknown option: ${arg}`);
    }
  }

  return {
    platforms: platforms.size > 0 ? [...platforms] : (["apple", "google-play"] as const),
    locales: locales.length > 0 ? [...new Set(locales)] : [...ALL_SHOWCASE_LOCALES],
    renderSheets,
  };
}

async function main() {
  const parsed = parseCliArgs(process.argv.slice(2));
  const translationFindings = auditShowcaseTranslations(parsed.locales);
  const assetFindings = await auditFramedGallery({
    platforms: parsed.platforms,
    locales: parsed.locales,
  });
  const findings = [...translationFindings, ...assetFindings];

  const reviewRoot = path.resolve(config.frames.outputDirectory, "../review");
  const sheetsDir = path.join(reviewRoot, "sheets");
  const sheets = parsed.renderSheets
    ? await buildReviewContactSheets({
        platforms: parsed.platforms,
        locales: parsed.locales,
        outputDir: sheetsDir,
      })
    : [];

  const manifest: ReviewManifest = {
    generatedAt: new Date().toISOString(),
    platforms: parsed.platforms,
    locales: parsed.locales,
    findings,
    sheets,
  };

  await mkdir(reviewRoot, { recursive: true });
  const manifestPath = path.join(reviewRoot, "review-manifest.json");
  await writeFile(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);

  const errors = findings.filter((f) => f.severity === "error");
  console.log(
    `Screenshot review audit: ${parsed.locales.length} locales across ${parsed.platforms.join(", ")} — ${errors.length} error(s), ${sheets.length} contact sheet(s).`,
  );
  console.log(`Manifest: ${manifestPath}`);
  for (const finding of findings) {
    console.log(
      `[${finding.severity.toUpperCase()}] (${finding.category}${finding.platform ? `/${finding.platform}` : ""}/${finding.locale}) ${finding.message}`,
    );
  }

  if (errors.length > 0) {
    process.exitCode = 1;
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await main();
}
