import { describe, expect, it } from "vitest";
import { getAuthErrorMessage } from "./auth-errors";

const t = (message: string) => message;
const fallback = "Something went wrong";

describe("getAuthErrorMessage", () => {
  it.each([
    [
      { code: "invalid_credentials", message: "Invalid login credentials" },
      "Incorrect email or password.",
    ],
    [
      { code: "user_already_exists", message: "User already registered" },
      "An account with this email already exists.",
    ],
    [
      { name: "AuthRetryableFetchError", message: "Network request failed" },
      "Check your connection and try again.",
    ],
  ])("translates known auth errors instead of showing their English text", (error, expected) => {
    expect(getAuthErrorMessage(error, t, fallback)).toBe(expected);
  });

  it.each([
    { code: "unexpected_failure", message: "Database error" },
    new Error("boom"),
    null,
    "oops",
  ])("falls back for unknown errors", (error) => {
    expect(getAuthErrorMessage(error, t, fallback)).toBe(fallback);
  });
});
