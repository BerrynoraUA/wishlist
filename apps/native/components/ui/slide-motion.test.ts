import { expect, it } from "vitest";
import { shouldCommitSlide } from "./slide-motion";

it.each([
  { progress: 0.85, velocity: 0, commits: true },
  { progress: 0.84, velocity: 0, commits: false },
  { progress: 0.6, velocity: 1200, commits: true },
  { progress: 0.6, velocity: 600, commits: false },
  { progress: 0.6, velocity: -1200, commits: false },
  { progress: 0.4, velocity: 3000, commits: false },
])("release at $progress with $velocity px/s commits: $commits", (release) => {
  expect(shouldCommitSlide(release.progress, release.velocity)).toBe(release.commits);
});
