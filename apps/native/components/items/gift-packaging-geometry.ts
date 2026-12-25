import { BOX_DESIGNS } from "@/components/items/gift-box";
import {
  easeInOut,
  easeSine,
  mix,
  phase,
  PHOTO_SMALL_AT,
  type PackagingDesign,
} from "@/components/items/gift-packaging-shapes";
import { PAPER_CY, PAPER_DESIGNS } from "@/components/items/gift-paper";

export type Packaging = "paper" | "box";

export const PACKAGING_DESIGNS: Record<Packaging, readonly PackagingDesign[]> = {
  paper: PAPER_DESIGNS,
  box: BOX_DESIGNS,
};

export const FULL_WIDTH = 268;
const STAGE_SCALE: Record<Packaging, { open: number; packed: number }> = {
  paper: { open: 1, packed: 1.25 },
  box: { open: 0.88, packed: 1.15 },
};

export const PACKAGING_STOPS: Record<Packaging, readonly number[]> = {
  paper: [PHOTO_SMALL_AT, 0.38, 0.5, 0.6, 0.7, 0.79],
  box: [PHOTO_SMALL_AT, 0.54, 0.72],
};
const PHOTO_COVERED_AT: Record<Packaging, number> = { paper: 0.7, box: 0.72 };

export const PACKAGING_GRADIENTS = [
  { id: "paper-inside", y1: 0, y2: 276, stops: ["#FFF6FA", "#F8D9E7"] },
  { id: "paper-outside", y1: 70, y2: 206, stops: ["#F07FB6", "#DB4A95"] },
  { id: "gold", y1: 104, y2: 154, stops: ["#FFE692", "#F2AE2C"] },
  { id: "gold-dark", y1: 112, y2: 186, stops: ["#C27C12", "#F0B034"] },
  { id: "violet-inside", y1: 0, y2: 276, stops: ["#FAF8FF", "#DDD5F8"] },
  { id: "violet-outside", y1: 70, y2: 206, stops: ["#9D89EA", "#6A53C8"] },
  { id: "blush", y1: 88, y2: 138, stops: ["#FFF0F6", "#F8AECE"] },
  { id: "blush-dark", y1: 96, y2: 170, stops: ["#D4699B", "#F6A9CA"] },
  { id: "navy-inside", y1: 0, y2: 276, stops: ["#F6F8FF", "#D3DDF4"] },
  { id: "navy-outside", y1: 70, y2: 206, stops: ["#3F5CA3", "#22346D"] },
  { id: "postage", y1: 180, y2: 222, stops: ["#EC6FAC", "#CC3C87"] },
  { id: "kraft-top", y1: 104, y2: 150, stops: ["#E3BC87", "#D9AC74"] },
  { id: "kraft-inside", y1: 104, y2: 150, stops: ["#A9773F", "#6E4520"] },
  { id: "kraft-front", y1: 150, y2: 250, stops: ["#D6A86F", "#B07E44"] },
] as const;

export function loosePhotoSize(packaging: Packaging) {
  "worklet";
  return FULL_WIDTH / STAGE_SCALE[packaging].open;
}

export function photoFrame(packaging: Packaging, packed: number) {
  "worklet";
  const shrink = easeSine(phase(packed, 0, PHOTO_SMALL_AT));
  const size = mix(loosePhotoSize(packaging), 116, shrink);
  if (packaging === "paper") return { cy: PAPER_CY, size };
  const lower = easeSine(phase(packed, PHOTO_SMALL_AT, 0.54));
  return { cy: mix(mix(PAPER_CY, 62, shrink), 200, lower), size: mix(size, 96, lower) };
}

export function stageFrame(packaging: Packaging, packed: number, pressedAt?: number) {
  "worklet";
  const t = easeInOut(phase(packed, PHOTO_COVERED_AT[packaging] - 0.1, 0.95));
  const { open, packed: close } = STAGE_SCALE[packaging];
  const press = pressedAt ? Math.sin(Math.PI * phase(packed, pressedAt - 0.01, 1)) : 0;
  return { scale: mix(open, close, t) - 0.03 * press, y: packaging === "box" ? -38 * t : 0 };
}
