import type { CaptureResult } from "posthog-js";

/** `=` can be percent-encoded, more than once, when a link sits inside another link. */
const SECRET_PARAMS = /(token|redirect_to)(=|%(?:25)*3D)[^&"'#\s]*/gi;

/**
 * Removes share tokens before an event is sent. `/share?token=` opens a private wishlist, and
 * `redirect_to` can carry that link through sign-in. PostHog repeats page URLs in person
 * properties, clicked links and heatmap keys, so every string in the event is checked.
 */
export function redactAnalyticsEvent(event: CaptureResult): CaptureResult {
  return {
    ...event,
    properties: redactRecord(event.properties),
    ...(event.$set && { $set: redactRecord(event.$set) }),
    ...(event.$set_once && { $set_once: redactRecord(event.$set_once) }),
  };
}

function redactText(text: string) {
  return text.replace(SECRET_PARAMS, "$1$2redacted");
}

function redactRecord(record: object): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(record).map(([key, value]) => [redactText(key), redactValue(value)]),
  );
}

function redactValue(value: unknown): unknown {
  if (typeof value === "string") return redactText(value);
  if (Array.isArray(value)) return value.map(redactValue);
  if (value && Object.getPrototypeOf(value) === Object.prototype) return redactRecord(value);
  return value;
}
