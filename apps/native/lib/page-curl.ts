const PEEL_END = 0.74;
const RADIUS = 34;
const QUARTER_ARC = (Math.PI / 2) * RADIUS;
export const PAGE_BACK_HEIGHT = 116;
const MAX_TILT_DEGREES = 3.5;

export type PageCurl = {
  curlStart: number;
  edge: number;
  backHeight: number;
  tilt: number;
};

// The worklets Babel plugin turns worklet functions into values, which are not hoisted, so
// this must stay above its callers.
function projectOntoPage(y: number, curlStart: number) {
  "worklet";
  if (y <= curlStart) return y;
  const angle = Math.min(Math.PI / 2, (y - curlStart) / RADIUS);
  return curlStart + RADIUS * Math.sin(angle);
}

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

export function curlBand(top: number, height: number, curlStart: number) {
  "worklet";
  const projectedTop = projectOntoPage(top, curlStart);
  return {
    translateY: projectedTop - top,
    scaleY: (projectOntoPage(top + height, curlStart) - projectedTop) / height,
  };
}
