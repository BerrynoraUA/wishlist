import * as React from "react";
import { useFrameCallback, useSharedValue } from "react-native-reanimated";
import { scheduleOnRN, scheduleOnUI } from "react-native-worklets";

const PERF_PROBE_ENABLED = process.env.EXPO_PUBLIC_PERF_PROBE === "1";
const PERF_SERVER_ORIGIN = process.env.EXPO_PUBLIC_PERF_SERVER_ORIGIN ?? "http://127.0.0.1:41939";

type ProbeCommand =
  | { seq: number; cmd: "start"; windowId: string }
  | { seq: number; cmd: "stop"; windowId: string }
  | { seq: number; cmd: "noop" };

/**
 * Lightweight UI-thread + JS-thread frame-interval probe for automated 120 fps
 * benchmarking. Completely inert unless EXPO_PUBLIC_PERF_PROBE=1 is baked into
 * the bundle. Uses long-polling so zero network traffic runs during a measured
 * interaction window.
 */
export function PerfProbe() {
  if (!PERF_PROBE_ENABLED) return null;
  return <ActivePerfProbe />;
}

function ActivePerfProbe() {
  const recording = useSharedValue(0);
  const uiSamples = useSharedValue<number[]>([]);

  const jsSamplesRef = React.useRef<number[]>([]);
  const jsRecordingRef = React.useRef(false);
  const jsRafRef = React.useRef<number | null>(null);
  const windowStartRef = React.useRef(0);
  const activeWindowIdRef = React.useRef<string | null>(null);

  const frameCallback = useFrameCallback(({ timeSincePreviousFrame }) => {
    if (recording.get() !== 1) return;
    if (timeSincePreviousFrame === null || timeSincePreviousFrame <= 0) return;
    uiSamples.modify((arr) => {
      "worklet";
      arr.push(timeSincePreviousFrame);
      return arr;
    });
  }, false);

  const postReport = React.useCallback((windowId: string, uiDts: number[]) => {
    const jsDts = jsSamplesRef.current;
    const durationMs = performance.now() - windowStartRef.current;
    jsSamplesRef.current = [];
    void fetch(`${PERF_SERVER_ORIGIN}/report`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ windowId, durationMs, uiDts, jsDts }),
    }).catch(() => {});
  }, []);

  const startWindow = React.useCallback(
    (windowId: string) => {
      if (jsRafRef.current !== null) {
        cancelAnimationFrame(jsRafRef.current);
        jsRafRef.current = null;
      }
      activeWindowIdRef.current = windowId;
      jsSamplesRef.current = [];
      jsRecordingRef.current = true;
      windowStartRef.current = performance.now();

      scheduleOnUI(() => {
        "worklet";
        uiSamples.set([]);
        recording.set(1);
      });
      frameCallback.setActive(true);

      let prev = performance.now();
      const tick = () => {
        if (!jsRecordingRef.current) return;
        const now = performance.now();
        jsSamplesRef.current.push(now - prev);
        prev = now;
        jsRafRef.current = requestAnimationFrame(tick);
      };
      jsRafRef.current = requestAnimationFrame(tick);
    },
    [frameCallback, recording, uiSamples],
  );

  const stopWindow = React.useCallback(
    (windowId: string) => {
      jsRecordingRef.current = false;
      if (jsRafRef.current !== null) {
        cancelAnimationFrame(jsRafRef.current);
        jsRafRef.current = null;
      }
      frameCallback.setActive(false);

      const reportWindowId = windowId || activeWindowIdRef.current || "unknown";
      scheduleOnUI(() => {
        "worklet";
        recording.set(0);
        const snapshot = uiSamples.get().slice();
        uiSamples.set([]);
        scheduleOnRN(postReport, reportWindowId, snapshot);
      });
    },
    [frameCallback, postReport, recording, uiSamples],
  );

  React.useEffect(() => {
    let cancelled = false;
    let seq = 0;

    const loop = async () => {
      while (!cancelled) {
        try {
          const response = await fetch(`${PERF_SERVER_ORIGIN}/cmd?seq=${seq}`);
          if (!response.ok) {
            await new Promise((resolve) => setTimeout(resolve, 250));
            continue;
          }
          const payload = (await response.json()) as ProbeCommand;
          if (cancelled) break;
          seq = payload.seq;
          if (payload.cmd === "start") startWindow(payload.windowId);
          else if (payload.cmd === "stop") stopWindow(payload.windowId);
        } catch {
          await new Promise((resolve) => setTimeout(resolve, 250));
        }
      }
    };

    void loop();
    return () => {
      cancelled = true;
      jsRecordingRef.current = false;
      if (jsRafRef.current !== null) cancelAnimationFrame(jsRafRef.current);
      frameCallback.setActive(false);
    };
  }, [frameCallback, startWindow, stopWindow]);

  return null;
}
