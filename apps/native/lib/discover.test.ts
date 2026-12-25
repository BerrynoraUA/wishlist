import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { getDaysUntil } from "./discover";

vi.mock("@/lib/items", () => ({}));
vi.mock("@/lib/wishlists", () => ({}));

beforeEach(() => {
  vi.stubEnv("TZ", "Europe/Dublin");
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

it.each([
  ["autumn, a 25 hour day", "2026-10-25T10:00:00Z", "2026-10-26"],
  ["spring, a 23 hour day", "2026-03-29T10:00:00Z", "2026-03-30"],
])("calls the next day one day away when the clocks change in %s", (_, now, eventDate) => {
  vi.setSystemTime(new Date(now));
  expect(getDaysUntil(eventDate)).toBe(1);
});
