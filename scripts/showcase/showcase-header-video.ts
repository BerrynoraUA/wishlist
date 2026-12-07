#!/usr/bin/env node

/**
 * App Store product page header video (iOS 27+): a looping 3840×1646 clip above the
 * listing, 30 or 60 fps, 5–30 s, .mov/.m4v/.mp4 (App Store Connect "Creative assets
 * specifications"). Prototype of the starter's header video, drawn like the Play feature
 * graphic: the wordmark and tagline stay still in Apple's art safe area while saved-gift
 * cards float on either side.
 *
 *     pnpm screenshots:header
 *
 * Writes header.mp4 and header.png (the first frame) under the framed output directory.
 * Needs the system ffmpeg and ffprobe. Apple names no codec; H.264 High, yuv420p, BT.709
 * with a silent AAC track is what other teams report Apple processes.
 */

import * as NodeChildProcess from "node:child_process";
import * as NodeFSP from "node:fs/promises";
import { once } from "node:events";
import * as NodePath from "node:path";
import * as NodeProcess from "node:process";
import * as NodeURL from "node:url";

import sharp from "sharp";

import {
  card,
  escapeXml,
  type FeatureGraphicCard,
  loadFeatureGraphicCards,
  measure,
} from "./showcase-feature-graphic.ts";
import { normalizeStorePng } from "./showcase-images.ts";
import showcaseConfig, { type ShowcaseFrameConfig } from "./showcase.config.ts";

export const HEADER_VIDEO = {
  width: 3840,
  height: 1646,
  /** 60, not 30: the cards float slowly, and at 30 fps their motion steps visibly. */
  fps: 60,
  seconds: 10,
  minSeconds: 5,
  maxSeconds: 30,
  /** "Art Safe Area" of Apple's header template: copy stays inside it on every crop. */
  safe: { x: 1097, y: 493, width: 1646, height: 661 },
  /** Float height as a share of the canvas, the starter's "float" preset. */
  amplitude: 0.025,
} as const;

const OUTPUT_DIRECTORY = "apple/header";

/** The feature graphic's cards at three times the size. */
const CARD_SCALE = 3;

/** Three cards down each side, outside the safe area, tilted like the feature graphic's. */
export const HEADER_CARDS = [
  {
    name: "Sony WH-1000XM5",
    price: "$399.99",
    asset: "sony-wh-1000xm5.jpg",
    x: 150,
    y: 170,
    angle: -5,
  },
  { name: "Soy candle", price: "$32.00", asset: "soy-candle.jpg", x: 190, y: 660, angle: -1.5 },
  { name: "Potted plant", price: "$45.00", asset: "potted-plant.jpg", x: 130, y: 1150, angle: 3.5 },
  {
    name: "AirPods Pro 3",
    price: "$249.00",
    asset: "airpods-pro-3.jpg",
    x: 2790,
    y: 220,
    angle: 4,
  },
  {
    name: "Kindle Paperwhite",
    price: "$159.99",
    asset: "kindle-paperwhite.jpg",
    x: 2750,
    y: 700,
    angle: -2.5,
  },
  {
    name: "Pour-over set",
    price: "$48.00",
    asset: "pour-over-set.jpg",
    x: 2810,
    y: 1170,
    angle: 2,
  },
] as const;

/**
 * How far card `index` floats, in pixels. The clip moves each card on a sine over its
 * whole length, so the first frame matches the still and the loop has no seam.
 * Neighbours move in opposite directions so the cards read as depth, not one sliding layer.
 */
export function headerMotionPeak(index: number): number {
  return (index % 2 ? -0.7 : 1) * HEADER_VIDEO.height * HEADER_VIDEO.amplitude;
}

function svgDocument(body: string): string {
  const { width, height } = HEADER_VIDEO;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">${body}</svg>`;
}

/** Gradient, wordmark and tagline: everything that stays still. */
function backgroundSvg(frames: ShowcaseFrameConfig): string {
  const { width, height, safe } = HEADER_VIDEO;
  const [from, to] = frames.background.light;
  const ink = frames.captionColor.light;
  const accent = frames.accentColor.light;
  const { wordmark, tagline } = frames.featureGraphic;
  const centreX = safe.x + safe.width / 2;
  const wordmarkSize = 280;
  const wordmarkBaseline = 860;
  const taglineSize = 92;
  const taglineBaseline = 1040;
  const swashWidth = measure(wordmark, wordmarkSize) + 130;
  return `<defs>
    <radialGradient id="wash" cx="0.5" cy="1" r="0.75">
      <stop offset="0" stop-color="${to}" />
      <stop offset="1" stop-color="${from}" />
    </radialGradient>
  </defs>
  <rect width="${width}" height="${height}" fill="url(#wash)" />
  <g transform="rotate(-1.1 ${centreX} ${wordmarkBaseline - wordmarkSize * 0.3})"><rect x="${centreX - swashWidth / 2}" y="${wordmarkBaseline - wordmarkSize * 0.78}" width="${swashWidth}" height="${Math.round(wordmarkSize * 0.98)}" rx="${Math.round(wordmarkSize * 0.18)}" fill="${accent}" opacity="0.3" /></g>
  <text x="${centreX}" y="${wordmarkBaseline}" text-anchor="middle" font-family="${escapeXml(frames.headlineFontFamily)}" font-size="${wordmarkSize}" font-weight="900" letter-spacing="-9" fill="${ink}">${escapeXml(wordmark)}</text>
  <text x="${centreX}" y="${taglineBaseline}" text-anchor="middle" font-family="${escapeXml(frames.fontFamily)}" font-size="${taglineSize}" font-weight="700" fill="${ink}" opacity="0.72">${escapeXml(tagline)}</text>`;
}

function cardSvg(index: number, item: FeatureGraphicCard, frames: ShowcaseFrameConfig): string {
  const { x, y, angle } = HEADER_CARDS[index]!;
  return `<g transform="translate(${x} ${y}) scale(${CARD_SCALE})">${card(index, item, 0, 0, angle, frames, frames.captionColor.light, frames.accentColor.light)}</g>`;
}

function run(command: string, args: readonly string[]): string {
  const result = NodeChildProcess.spawnSync(command, args, { encoding: "utf8" });
  if (result.error) throw new Error(`${command} is not installed. Install ffmpeg (with ffprobe).`);
  if (result.status !== 0) throw new Error(`${command} failed: ${result.stderr.trim()}`);
  return result.stdout;
}

/** A card's own rows, premultiplied RGBA, so shifting it by a fraction of a pixel blends cleanly. */
interface CardLayer {
  readonly index: number;
  readonly top: number;
  readonly rows: number;
  readonly pixels: Uint8Array;
}

async function cardLayer(index: number, svg: string): Promise<CardLayer> {
  const { width, height } = HEADER_VIDEO;
  const rgba = await sharp(Buffer.from(svgDocument(svg)))
    .ensureAlpha()
    .raw()
    .toBuffer();
  let top: number = height;
  let bottom = 0;
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      if (rgba[(y * width + x) * 4 + 3]) {
        top = Math.min(top, y);
        bottom = y;
        break;
      }
    }
  }
  const pixels = new Uint8Array(rgba.subarray(top * width * 4, (bottom + 1) * width * 4));
  for (let offset = 0; offset < pixels.length; offset += 4) {
    const alpha = pixels[offset + 3]!;
    for (let channel = 0; channel < 3; channel += 1) {
      pixels[offset + channel] = Math.round((pixels[offset + channel]! * alpha) / 255);
    }
  }
  return { index, top, rows: bottom - top + 1, pixels };
}

/**
 * One RGB frame: the background with every card drawn `headerMotionPeak × sin` pixels off its
 * rest position. Offsets are fractional and each card row is blended between its two nearest
 * source rows; whole-pixel moves would hold a slow card still for several frames at a time.
 */
function composeFrame(background: Buffer, cards: readonly CardLayer[], time: number): Buffer {
  const { width, height, seconds } = HEADER_VIDEO;
  const frame = Buffer.from(background);
  const wave = Math.sin((2 * Math.PI * time) / seconds);
  for (const layer of cards) {
    const shift = headerMotionPeak(layer.index) * wave;
    const first = Math.max(0, Math.floor(layer.top + shift));
    const last = Math.min(height - 1, Math.ceil(layer.top + layer.rows + shift));
    for (let y = first; y <= last; y += 1) {
      const source = y - layer.top - shift;
      const upper = Math.floor(source);
      const weight = source - upper;
      for (let x = 0; x < width; x += 1) {
        const above = upper >= 0 && upper < layer.rows ? (upper * width + x) * 4 : -1;
        const below = upper + 1 >= 0 && upper + 1 < layer.rows ? ((upper + 1) * width + x) * 4 : -1;
        const alphaAbove = above < 0 ? 0 : layer.pixels[above + 3]!;
        const alphaBelow = below < 0 ? 0 : layer.pixels[below + 3]!;
        const alpha = alphaAbove * (1 - weight) + alphaBelow * weight;
        if (alpha === 0) continue;
        const out = (y * width + x) * 3;
        for (let channel = 0; channel < 3; channel += 1) {
          const colour =
            (above < 0 ? 0 : layer.pixels[above + channel]!) * (1 - weight) +
            (below < 0 ? 0 : layer.pixels[below + channel]!) * weight;
          frame[out + channel] = Math.round(colour + frame[out + channel]! * (1 - alpha / 255));
        }
      }
    }
  }
  return frame;
}

/** Raw RGB frames on stdin, silent stereo AAC alongside. */
function encodeArgs(output: string): string[] {
  const { width, height, fps, seconds } = HEADER_VIDEO;
  return [
    "-hide_banner",
    "-loglevel",
    "error",
    "-y",
    "-f",
    "rawvideo",
    "-pix_fmt",
    "rgb24",
    "-s",
    `${width}x${height}`,
    "-framerate",
    String(fps),
    "-i",
    "-",
    "-f",
    "lavfi",
    "-i",
    "anullsrc=r=48000:cl=stereo",
    "-map",
    "0:v",
    "-map",
    "1:a",
    "-t",
    String(seconds),
    "-c:v",
    "libx264",
    "-profile:v",
    "high",
    "-crf",
    "16",
    "-pix_fmt",
    "yuv420p",
    "-color_primaries",
    "bt709",
    "-color_trc",
    "bt709",
    "-colorspace",
    "bt709",
    "-c:a",
    "aac",
    "-b:a",
    "128k",
    "-movflags",
    "+faststart",
    output,
  ];
}

async function encode(background: Buffer, cards: readonly CardLayer[], output: string) {
  const ffmpeg = NodeChildProcess.spawn("ffmpeg", encodeArgs(output), {
    stdio: ["pipe", "inherit", "inherit"],
  });
  const exited = new Promise<number | null>((resolve, reject) => {
    ffmpeg.once("error", () =>
      reject(new Error("ffmpeg is not installed. Install ffmpeg (with ffprobe).")),
    );
    ffmpeg.once("close", resolve);
  });
  const { fps, seconds } = HEADER_VIDEO;
  for (let index = 0; index < fps * seconds; index += 1) {
    if (!ffmpeg.stdin.write(composeFrame(background, cards, index / fps))) {
      await once(ffmpeg.stdin, "drain");
    }
  }
  ffmpeg.stdin.end();
  if ((await exited) !== 0) throw new Error("ffmpeg could not encode the header video.");
}

export interface VideoProbe {
  readonly streams: readonly {
    readonly codec_type: string;
    readonly width?: number;
    readonly height?: number;
    readonly avg_frame_rate?: string;
  }[];
  readonly format: { readonly duration: string };
}

/** What App Store Connect would reject. */
export function headerVideoProblems(probe: VideoProbe): string[] {
  const video = probe.streams.find((stream) => stream.codec_type === "video");
  if (!video) return ["no video stream"];
  const problems: string[] = [];
  if (video.width !== HEADER_VIDEO.width || video.height !== HEADER_VIDEO.height) {
    problems.push(
      `${video.width}×${video.height}, expected ${HEADER_VIDEO.width}×${HEADER_VIDEO.height}`,
    );
  }
  const [numerator = 0, denominator = 1] = (video.avg_frame_rate ?? "0/1").split("/").map(Number);
  const fps = denominator ? numerator / denominator : 0;
  if (Math.abs(fps - 30) > 0.01 && Math.abs(fps - 60) > 0.01) {
    problems.push(`${fps} fps, expected 30 or 60`);
  }
  const seconds = Number(probe.format.duration);
  if (!(seconds >= HEADER_VIDEO.minSeconds && seconds <= HEADER_VIDEO.maxSeconds)) {
    problems.push(
      `${seconds}s long, expected ${HEADER_VIDEO.minSeconds}–${HEADER_VIDEO.maxSeconds}s`,
    );
  }
  return problems;
}

async function main(): Promise<void> {
  const frames = showcaseConfig.frames;
  const repoRoot = NodePath.resolve(
    NodePath.dirname(NodeURL.fileURLToPath(import.meta.url)),
    "../..",
  );
  const destination = NodePath.resolve(repoRoot, frames.outputDirectory, OUTPUT_DIRECTORY);
  await NodeFSP.mkdir(destination, { recursive: true });
  const items = await loadFeatureGraphicCards(HEADER_CARDS);
  const background = await sharp(Buffer.from(svgDocument(backgroundSvg(frames))))
    .removeAlpha()
    .raw()
    .toBuffer();
  const cards = await Promise.all(
    items.map((item, index) => cardLayer(index, cardSvg(index, item, frames))),
  );

  // The still is the first frame itself, so the two cannot drift apart.
  const still = NodePath.join(destination, "header.png");
  const first = sharp(composeFrame(background, cards, 0), {
    raw: { width: HEADER_VIDEO.width, height: HEADER_VIDEO.height, channels: 3 },
  });
  await NodeFSP.writeFile(still, await normalizeStorePng(await first.png().toBuffer()));

  const video = NodePath.join(destination, "header.mp4");
  await encode(background, cards, video);
  const probe = JSON.parse(
    run("ffprobe", [
      "-v",
      "error",
      "-of",
      "json",
      "-show_entries",
      "stream=codec_type,width,height,avg_frame_rate:format=duration",
      video,
    ]),
  ) as VideoProbe;
  const problems = headerVideoProblems(probe);
  if (problems.length > 0) throw new Error(`Header video: ${problems.join("; ")}`);

  NodeProcess.stdout.write(
    `Rendered the App Store header video at ${NodePath.relative(repoRoot, video)} and its first frame at ${NodePath.relative(repoRoot, still)}\n`,
  );
}

if (import.meta.url === NodeURL.pathToFileURL(NodeProcess.argv[1] ?? "").href) {
  await main();
}
