import { Extrapolation, interpolate } from "react-native-reanimated";

export type Island = { centerX: number; centerY: number; width: number; height: number };
export type Circle = { x: number; y: number; radius: number };

export const AVATAR_SIZE = 100;

/** Dynamic Island iPhones report at least this much top inset; notched ones report less. */
const ISLAND_MIN_TOP_INSET = 59;
/** The island sits this far above the bottom of the top inset on every model. */
const ISLAND_TOP_TO_INSET = 48;
/**
 * The narrowest island, on the iPhone 18 Pro; older ones are about 125 wide. Drawing the
 * narrow one everywhere keeps it hidden behind the real cutout.
 */
const ISLAND_WIDTH = 95;
const ISLAND_HEIGHT = 37;

/** Distance between the avatar and the island at which the two start to pull together. */
const CONTACT_GAP = 12;

/** iOS has no API for the island's frame, so it is derived from the safe area. */
export function getIsland({
  windowWidth,
  topInset,
}: {
  windowWidth: number;
  topInset: number;
}): Island | null {
  if (process.env.EXPO_OS !== "ios" || topInset < ISLAND_MIN_TOP_INSET) return null;

  return {
    centerX: windowWidth / 2,
    centerY: topInset - ISLAND_TOP_TO_INSET + ISLAND_HEIGHT / 2,
    width: ISLAND_WIDTH,
    height: ISLAND_HEIGHT,
  };
}

/** The avatar shrinking from its resting place into the island as `progress` goes 0 to 1. */
export function meltAvatar(progress: number, rest: Circle, targetY: number): Circle {
  "worklet";
  return {
    x: rest.x,
    y: interpolate(progress, [0, 1], [rest.y, targetY], Extrapolation.CLAMP),
    radius: interpolate(
      progress,
      [0, 0.5, 0.75, 1],
      [rest.radius, rest.radius * 0.8, rest.radius * 0.52, rest.radius * 0.2],
      Extrapolation.CLAMP,
    ),
  };
}

/** 0 while the avatar hangs free of the island, 1 once it is half swallowed. */
export function islandContact(island: Island, avatar: Circle) {
  "worklet";
  const gap = avatar.y - avatar.radius - (island.centerY + island.height / 2);
  return interpolate(gap, [-avatar.radius * 0.8, CONTACT_GAP], [1, 0], Extrapolation.CLAMP);
}

/**
 * The black liquid: the island, the avatar's disc, and the neck joining them. Every part
 * winds clockwise, so overlaps stay filled under the nonzero rule. Null while they are apart,
 * and once the avatar is wholly behind the island.
 */
export function meltPath(island: Island, avatar: Circle): string | null {
  "worklet";
  const contact = islandContact(island, avatar);
  if (contact <= 0) return null;

  const { centerX: cx, centerY: iy } = island;
  const { y: ay } = avatar;
  // A hair smaller than the photo on top of it, so no black rim shows around the edge.
  const r = avatar.radius - 0.75;
  const corner = island.height / 2;
  const flat = island.width / 2 - corner;
  const islandBottom = iy + corner;

  // Where the neck lands on the avatar: its very top on first contact, then round to the
  // sides, then below them, so the last of it still hangs from the island as a droplet.
  const overhang = ay + r - islandBottom;
  if (overhang <= 0) return null;
  const landingCos = Math.max(
    -1,
    Math.min(
      Math.cos((contact * Math.PI) / 2),
      (ay - islandBottom - overhang * 0.35 * contact) / r,
    ),
  );
  const landingSin = Math.sqrt(1 - landingCos * landingCos);
  const landingX = r * landingSin;
  const landingY = ay - r * landingCos;

  // Where it leaves the island: flared past the landing, then up round the corner.
  const topX =
    interpolate(contact, [0, 0.2], [0, 1], Extrapolation.CLAMP) *
    Math.min(landingX + 6 + overhang * 0.35, flat + corner * 0.7);
  const cornerSin = Math.max(0, topX - flat) / corner;
  const cornerCos = Math.sqrt(1 - cornerSin * cornerSin);
  const topY = iy + corner * cornerCos;

  // Handles follow both outlines' tangents, and never cross the center line.
  const reach = Math.hypot(topX - landingX, topY - landingY) * 0.45;
  const topReach = Math.min(reach, topX * 0.9, Math.abs(topX - landingX) + 8);
  const landingReach = Math.min(reach, landingCos > 0.01 ? (landingX / landingCos) * 0.9 : reach);
  const topHandleX = topX - cornerCos * topReach;
  const topHandleY = topY + cornerSin * topReach;
  const landingHandleX = landingX - landingCos * landingReach;
  const landingHandleY = landingY - landingSin * landingReach;

  const islandPath =
    `M${cx - flat} ${iy - corner}H${cx + flat}` +
    `A${corner} ${corner} 0 0 1 ${cx + flat} ${iy + corner}H${cx - flat}` +
    `A${corner} ${corner} 0 0 1 ${cx - flat} ${iy - corner}Z`;
  const avatarPath = `M${cx - r} ${ay}A${r} ${r} 0 0 1 ${cx + r} ${ay}A${r} ${r} 0 0 1 ${cx - r} ${ay}Z`;
  const neckPath =
    `M${cx - topX} ${topY}H${cx + topX}` +
    `C${cx + topHandleX} ${topHandleY} ${cx + landingHandleX} ${landingHandleY} ${cx + landingX} ${landingY}` +
    `H${cx - landingX}` +
    `C${cx - landingHandleX} ${landingHandleY} ${cx - topHandleX} ${topHandleY} ${cx - topX} ${topY}Z`;

  return islandPath + neckPath + avatarPath;
}
