/** Pure parts of the slide-to-confirm control. Per-frame functions are worklets. */

/** Letting go this far along commits. */
export const COMMIT_AT = 0.9;
/** A flick (px/s) commits from halfway on. */
const FLICK_VELOCITY = 900;

/** `velocity` is positive towards the end of the track. */
export function shouldCommitSlide(progress: number, velocity: number) {
  "worklet";
  return progress >= COMMIT_AT || (progress > 0.5 && velocity > FLICK_VELOCITY);
}

export const SLIDER_HEIGHT = 58;
export const SLIDER_INSET = 4;
export const SLIDER_THUMB = SLIDER_HEIGHT - SLIDER_INSET * 2;

/** The last grain is gone by then. */
export const DUST_MS = 1200;

type Grain = {
  /** Distance from the thumb's end of the track, 0 to 1. */
  along: number;
  /** Height inside the track, 0 to 1. */
  across: number;
  delay: number;
  life: number;
  rise: number;
  drift: number;
  phase: number;
};

/** A third of the dust is packed into the thumb, the rest lies along the track. */
export function makeGrains(count: number, trackWidth: number): Grain[] {
  return Array.from({ length: count }, (_, index) => {
    const angle = Math.random() * Math.PI * 2;
    const radius = Math.sqrt(Math.random()) * 0.5;
    const thumb = (SLIDER_THUMB / trackWidth) * (0.5 + Math.cos(angle) * radius);
    const inThumb = index % 3 === 0;
    const along = inThumb ? thumb : Math.random();
    return {
      along,
      across: inThumb ? 0.5 + Math.sin(angle) * radius * 0.86 : 0.06 + Math.random() * 0.88,
      delay: along * 380 + Math.random() * 90,
      life: 560 + Math.random() * 170,
      rise: 0.75 + Math.random() * 0.4,
      drift: 10 + Math.random() * 26,
      phase: Math.random() * Math.PI * 2,
    };
  });
}

/** All grains as zero-length strokes; `left` and `top` place the track on the canvas. */
export function dustPath(
  grains: readonly Grain[],
  elapsed: number,
  track: { left: number; top: number; width: number },
  reversed: boolean,
) {
  "worklet";
  let d = "";
  for (const grain of grains) {
    const age = Math.max(0, (elapsed - grain.delay) / grain.life);
    if (age >= 1) continue;
    const along = reversed ? grain.along : 1 - grain.along;
    const sway = (Math.sin(grain.phase + age * 4) - Math.sin(grain.phase)) * grain.drift;
    const x = track.left + along * track.width + sway;
    const y =
      track.top + grain.across * SLIDER_HEIGHT - Math.pow(age, 1.7) * grain.rise * track.top;
    d += `M${Math.round(x * 10) / 10} ${Math.round(y * 10) / 10}h.01`;
  }
  return d || "M0 0";
}
