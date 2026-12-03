/** Vertical span on screen, in window coordinates. */
export type VerticalSpan = { top: number; bottom: number };

/**
 * Top edge for the guide card so it never covers the highlighted target or its tooltip.
 * A target below the card pulls the card down to sit just above it, which uncovers the
 * content in between. A target above the card leaves it in place. On overlap the card
 * moves below the target when it fits there, otherwise above.
 */
export function placeGuideCard({
  avoid,
  cardHeight,
  defaultTop,
  maxBottom,
  minTop,
  gap = 8,
}: {
  avoid: VerticalSpan | null;
  cardHeight: number;
  defaultTop: number;
  maxBottom: number;
  minTop: number;
  gap?: number;
}): number {
  const clampTop = (top: number) => Math.max(minTop, Math.min(top, maxBottom - cardHeight));
  if (!avoid) return clampTop(defaultTop);

  const above = avoid.top - gap - cardHeight;
  const below = avoid.bottom + gap;
  if (avoid.top >= defaultTop + cardHeight + gap) return clampTop(above);
  if (avoid.bottom + gap <= defaultTop) return clampTop(defaultTop);
  return below + cardHeight <= maxBottom ? below : clampTop(above);
}
