import * as React from "react";
import type { LayoutRectangle, View } from "react-native";
import { isGuideTargetVisible, type GuideBounds } from "./guide-layout";

export type RegisteredGuideTarget = {
  ref: React.RefObject<Pick<View, "measureInWindow"> | null>;
  attachedTooltip: boolean;
  portalHighlight: boolean;
  footer: boolean;
  horizontalOffset?: number;
  preferredSide?: "top" | "bottom";
  verticalOffset?: number;
  /** Added to the measured x, for parents whose native measurement is known to be off. */
  windowXCorrection?: () => number;
  activate?: () => void;
};

type Scope = { targetId: string; bounds: GuideBounds };
type Measurement = {
  target: RegisteredGuideTarget;
  rect: LayoutRectangle;
};

export function useGuideTargetMeasurement(scope: Scope | null) {
  const targets = React.useRef(new Map<string, RegisteredGuideTarget>());
  const currentScope = React.useRef<Scope | null>(null);
  const frame = React.useRef<number | null>(null);
  const scrollTimer = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const request = React.useRef(0);
  const [sample, setSample] = React.useState<{
    scope: Scope;
    measurement: Measurement | null;
  } | null>(null);

  const getTarget = React.useCallback((id: string) => targets.current.get(id), []);

  const requestLayoutMeasure = React.useCallback(() => {
    if (!currentScope.current || frame.current !== null) return;
    frame.current = requestAnimationFrame(() => {
      frame.current = null;
      const scope = currentScope.current;
      if (!scope) return;

      const generation = ++request.current;
      const target = getTarget(scope.targetId);
      const view = target?.ref.current;
      const clearMeasurement = () =>
        setSample((previous) =>
          previous?.scope === scope && !previous.measurement
            ? previous
            : { scope, measurement: null },
        );
      if (!target || !view) {
        clearMeasurement();
        return;
      }

      view.measureInWindow((measuredX, y, width, height) => {
        if (
          scope !== currentScope.current ||
          generation !== request.current ||
          target !== getTarget(scope.targetId) ||
          view !== target.ref.current
        )
          return;

        const x = measuredX + (target.windowXCorrection?.() ?? 0);
        if (!isGuideTargetVisible({ x, y, width, height }, scope.bounds)) {
          clearMeasurement();
          return;
        }

        const rect = {
          x: Math.round(x),
          y: Math.round(y),
          width: Math.round(width),
          height: Math.round(height),
        };
        setSample((previous) => {
          const last = previous?.measurement;
          return previous?.scope === scope &&
            last?.target === target &&
            last.rect.x === rect.x &&
            last.rect.y === rect.y &&
            last.rect.width === rect.width &&
            last.rect.height === rect.height
            ? previous
            : { scope, measurement: { target, rect } };
        });
      });
    });
  }, [getTarget]);

  const requestMeasure = React.useCallback(() => {
    if (!currentScope.current || scrollTimer.current !== null) return;
    // Keep the final scroll position even when scrolling stops inside the interval.
    scrollTimer.current = setTimeout(() => {
      scrollTimer.current = null;
      requestLayoutMeasure();
    }, 50);
  }, [requestLayoutMeasure]);

  const registerTarget = React.useCallback(
    (id: string, target: RegisteredGuideTarget) => {
      targets.current.set(id, target);
      if (id === currentScope.current?.targetId) requestLayoutMeasure();
      return () => {
        if (getTarget(id) !== target) return;
        targets.current.delete(id);
        if (id === currentScope.current?.targetId) requestLayoutMeasure();
      };
    },
    [getTarget, requestLayoutMeasure],
  );

  React.useLayoutEffect(() => {
    currentScope.current = scope;
    requestLayoutMeasure();
    return () => {
      currentScope.current = null;
      if (frame.current !== null) cancelAnimationFrame(frame.current);
      if (scrollTimer.current !== null) clearTimeout(scrollTimer.current);
      frame.current = null;
      scrollTimer.current = null;
    };
  }, [requestLayoutMeasure, scope]);

  return {
    measurement: sample?.scope === scope ? sample.measurement : null,
    awaitingMeasurement: Boolean(scope && sample?.scope !== scope),
    getTarget,
    registerTarget,
    requestMeasure,
    requestLayoutMeasure,
  };
}
