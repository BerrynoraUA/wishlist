import { describe, expect, it } from "vitest";
import { isNotFoundError } from "./errors";

describe("isNotFoundError", () => {
  it("reads an RPC's missing-record errors as not found", () => {
    expect(isNotFoundError({ code: "P0001", message: "Wishlist not found" })).toBe(true);
    expect(isNotFoundError({ code: "P0001", message: "Cannot access wishlist" })).toBe(true);
    expect(isNotFoundError({ code: "P0001", message: "Secret Santa event not found" })).toBe(true);
    expect(isNotFoundError({ code: "22P02", message: "invalid input syntax for type uuid" })).toBe(
      true,
    );
  });

  it("leaves connection and server failures retryable", () => {
    expect(isNotFoundError({ code: "", message: "TypeError: Network request failed" })).toBe(false);
    expect(isNotFoundError({ code: "P0001", message: "Not authenticated" })).toBe(false);
    expect(isNotFoundError({ code: "PGRST301", message: "JWT expired" })).toBe(false);
    expect(isNotFoundError(new TypeError("Network request failed"))).toBe(false);
  });
});
