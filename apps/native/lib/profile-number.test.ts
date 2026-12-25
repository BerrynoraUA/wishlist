import { expect, test } from "vitest";
import { parseProfileNumber } from "./profile-number";

test("keeps half sizes typed with a comma or a dot", () => {
  expect(parseProfileNumber("42,5")).toBe(42.5);
  expect(parseProfileNumber(" 42.5 ")).toBe(42.5);
});

test("clears the size only when the field is empty", () => {
  expect(parseProfileNumber(" ")).toBeNull();
  expect(parseProfileNumber("0")).toBe(0);
});
