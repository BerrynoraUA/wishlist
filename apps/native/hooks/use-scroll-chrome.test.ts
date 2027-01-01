// @vitest-environment jsdom
import { act, createElement, useRef } from "react";
import { createRoot, type Root } from "react-dom/client";
import type { NativeScrollEvent, NativeSyntheticEvent } from "react-native";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { advanceBackButtonScroll, useScrollChrome } from "./use-scroll-chrome";

vi.mock("react-native-reanimated", () => ({
  useSharedValue: <T>(initial: T) =>
    useRef({
      value: initial,
      get() {
        return this.value;
      },
      set(next: T) {
        this.value = next;
      },
    }).current,
}));

function scrollThrough(...offsets: number[]) {
  return offsets.reduce(advanceBackButtonScroll, { anchorY: 0, hidden: false });
}

function scrollEvent(y: number) {
  return {
    nativeEvent: {
      contentOffset: { x: 0, y },
      contentSize: { width: 390, height: 2000 },
      layoutMeasurement: { width: 390, height: 844 },
    },
  } as NativeSyntheticEvent<NativeScrollEvent>;
}

describe("back button scroll", () => {
  it("leaves on a deliberate scroll down", () => {
    expect(scrollThrough(40).hidden).toBe(true);
  });

  it("stays put for a finger resting on the list", () => {
    expect(scrollThrough(6).hidden).toBe(false);
  });

  it("returns on a deliberate scroll up from the furthest point", () => {
    expect(scrollThrough(300, 600, 590).hidden).toBe(true);
    expect(scrollThrough(300, 600, 580).hidden).toBe(false);
  });

  it("is always there at the top of the list", () => {
    expect(scrollThrough(300, 0).hidden).toBe(false);
  });
});

describe("useScrollChrome", () => {
  let root: Root;
  let container: HTMLDivElement;

  beforeEach(() => {
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
    container = document.createElement("div");
    root = createRoot(container);
  });

  afterEach(() => act(() => root.unmount()));

  it("updates scroll chrome shared values without re-rendering the host screen", () => {
    let renders = 0;
    let chrome!: ReturnType<typeof useScrollChrome>;

    function Harness() {
      renders++;
      chrome = useScrollChrome(200);
      return null;
    }

    act(() => root.render(createElement(Harness)));
    expect(renders).toBe(1);
    expect(chrome.backButtonHidden.get()).toBe(false);
    expect(chrome.scrimVisible.get()).toBe(false);
    expect(chrome.heroVisible.get()).toBe(true);

    act(() => {
      chrome.onScroll(scrollEvent(40));
      chrome.onScroll(scrollEvent(240));
    });

    expect(renders).toBe(1);
    expect(chrome.backButtonHidden.get()).toBe(true);
    expect(chrome.scrimVisible.get()).toBe(true);
    expect(chrome.heroVisible.get()).toBe(false);

    act(() => {
      chrome.onScroll(scrollEvent(180));
    });

    expect(renders).toBe(1);
    expect(chrome.backButtonHidden.get()).toBe(false);
    expect(chrome.scrimVisible.get()).toBe(false);
    expect(chrome.heroVisible.get()).toBe(true);
  });
});
