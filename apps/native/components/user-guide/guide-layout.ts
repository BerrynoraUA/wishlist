import type { LayoutRectangle } from "react-native";

/** Vertical span on screen, in window coordinates. */
export type VerticalSpan = { top: number; bottom: number };

export type GuideBounds = VerticalSpan & { left: number; right: number };
type TooltipSide = "top" | "bottom";

export function isGuideTargetVisible(rect: LayoutRectangle, bounds: GuideBounds) {
  const { x, y, width, height } = rect;
  return (
    [x, y, width, height].every(Number.isFinite) &&
    width > 0 &&
    height > 0 &&
    x < bounds.right &&
    x + width > bounds.left &&
    y < bounds.bottom &&
    y + height > bounds.top
  );
}

export function placeGuideTooltip({
  target,
  bounds,
  preferredSide,
  footer,
  minHeight,
  horizontalOffset = 0,
  verticalOffset = 0,
}: {
  target: LayoutRectangle;
  bounds: GuideBounds;
  preferredSide?: TooltipSide;
  footer?: boolean;
  minHeight: number;
  horizontalOffset?: number;
  verticalOffset?: number;
}) {
  const width = Math.min(230, bounds.right - bounds.left);
  if (width < 44) return null;

  const topGap = Math.max(8, 8 - verticalOffset);
  const bottomGap = Math.max(8, 8 + verticalOffset);
  const above = target.y - topGap - bounds.top;
  const below = bounds.bottom - target.y - target.height - bottomGap;
  const side = footer
    ? "top"
    : preferredSide && (preferredSide === "top" ? above : below) >= minHeight
      ? preferredSide
      : above >= below
        ? "top"
        : "bottom";
  const maxHeight = side === "top" ? above : below;
  if (maxHeight < minHeight) return null;

  const center = target.x + target.width / 2;
  const left = Math.max(
    bounds.left,
    Math.min(center - width / 2 + horizontalOffset, bounds.right - width),
  );
  return {
    left,
    width,
    maxHeight,
    side,
    gap: side === "top" ? topGap : bottomGap,
    arrowLeft: Math.max(6, Math.min(center - left - 6, width - 18)),
  };
}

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
