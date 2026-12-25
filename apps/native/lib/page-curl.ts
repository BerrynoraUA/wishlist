/** Share of a turn spent peeling the page up; the rest folds its back over the binding. */
const PEEL_END = 0.74;
/** Radius of the bend in the lifted paper. */
const RADIUS = 34;
const QUARTER_ARC = (Math.PI / 2) * RADIUS;
/** How far the back of the page stands above the fold at its tallest. */
export const PAGE_BACK_HEIGHT = 116;
const MAX_TILT_DEGREES = 3.5;

/**
 * A wall-calendar page turned over its top binding, seen from the front. Everything above
 * `curlStart` still lies flat, the next quarter arc bends towards the viewer and
 * foreshortens, and what is past that shows only as the blank back rising from `edge`.
 */
export type PageCurl = {
  curlStart: number;
  /** Lowest visible point of the page. */
  edge: number;
  backHeight: number;
  /** Slant of the fold, in degrees: one corner is lifted ahead of the other. */
  tilt: number;
};

/**
 * Where a point `y` down the flat page appears once the page is curled. Declared before its
 * callers: the worklet transform turns functions into values, which are not hoisted.
 */
function projectOntoPage(y: number, curlStart: number) {
  "worklet";
  if (y <= curlStart) return y;
  const angle = Math.min(Math.PI / 2, (y - curlStart) / RADIUS);
  return curlStart + RADIUS * Math.sin(angle);
}

/** `progress` runs from 0 (page at rest) to 1 (page gone behind the binding). */
export function getPageCurl(progress: number, pageHeight: number): PageCurl {
  "worklet";
  const peel = Math.min(1, progress / PEEL_END);
  const fold = Math.max(0, (progress - PEEL_END) / (1 - PEEL_END));
  const curlStart = pageHeight - peel * (pageHeight + RADIUS);
  const pastFold = pageHeight - curlStart - QUARTER_ARC;
  const risen = Math.max(0, pastFold / (pageHeight + RADIUS - QUARTER_ARC));

  return {
    curlStart,
    edge: projectOntoPage(pageHeight, curlStart),
    backHeight: PAGE_BACK_HEIGHT * Math.pow(risen, 1.5) * Math.cos((fold * Math.PI) / 2),
    tilt: MAX_TILT_DEGREES * Math.sin(peel * Math.PI),
  };
}

/** Places a horizontal band of the page's front on the curl, squashing it as it bends. */
export function curlBand(top: number, height: number, curlStart: number) {
  "worklet";
  const projectedTop = projectOntoPage(top, curlStart);
  return {
    translateY: projectedTop - top,
    scaleY: (projectOntoPage(top + height, curlStart) - projectedTop) / height,
  };
}
