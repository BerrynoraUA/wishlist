// @vitest-environment jsdom
import { act, createElement, useLayoutEffect } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  useGuideTargetMeasurement,
  type RegisteredGuideTarget,
} from "./use-guide-target-measurement";

type Scope = Parameters<typeof useGuideTargetMeasurement>[0];
type MeasureCallback = Parameters<
  NonNullable<RegisteredGuideTarget["ref"]["current"]>["measureInWindow"]
>[0];

describe("guide target measurements", () => {
  const bounds = { left: 12, right: 390, top: 60, bottom: 820 };
  const callbacks: MeasureCallback[] = [];
  const target: RegisteredGuideTarget = {
    ref: {
      current: {
        measureInWindow: (callback) => {
          callbacks.push(callback);
        },
      },
    },
    attachedTooltip: true,
    portalHighlight: false,
    footer: false,
  };
  let root: Root;
  let container: HTMLDivElement;
  let moveTarget: () => void;

  function Probe({ scope }: { scope: Scope }) {
    const { measurement, registerTarget, requestMeasure } = useGuideTargetMeasurement(scope);
    useLayoutEffect(() => registerTarget("create", target), [registerTarget]);
    useLayoutEffect(() => {
      moveTarget = requestMeasure;
    }, [requestMeasure]);
    return createElement("output", null, measurement?.rect.x ?? "no pointer");
  }

  function show(scope: Scope) {
    act(() => root.render(createElement(Probe, { scope })));
    act(() => vi.advanceTimersByTime(20));
  }

  beforeEach(() => {
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
    vi.useFakeTimers();
    container = document.createElement("div");
    root = createRoot(container);
    callbacks.length = 0;
  });

  afterEach(() => {
    act(() => root.unmount());
    vi.useRealTimers();
  });

  it("drops the old pointer during a fold and ignores results from before it", () => {
    show({ targetId: "create", bounds });
    act(() => callbacks[0](260, 730, 50, 50));
    expect(container.textContent).toBe("260");

    act(() => moveTarget());
    act(() => vi.advanceTimersByTime(70));
    show({ targetId: "create", bounds: { ...bounds, right: 290 } });
    expect(container.textContent).toBe("no pointer");

    act(() => callbacks[2](224, 730, 50, 50));
    act(() => callbacks[1](280, 730, 50, 50));
    expect(container.textContent).toBe("224");
  });

  it("clears the pointer when the user leaves the step and the old target still responds", () => {
    show({ targetId: "create", bounds });
    show(null);
    act(() => callbacks[0](260, 730, 50, 50));
    expect(container.textContent).toBe("no pointer");
  });

  it("shows a target at the final scroll position and hides it off screen", () => {
    show({ targetId: "create", bounds });
    act(() => callbacks[0](260, 730, 50, 50));
    act(() => {
      moveTarget();
      moveTarget();
      vi.advanceTimersByTime(70);
    });
    act(() => callbacks[1](260, 900, 50, 50));
    expect(container.textContent).toBe("no pointer");
  });
});
