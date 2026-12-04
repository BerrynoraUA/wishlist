import { describe, expect, it } from "vitest";
import { getLinkUrl } from "./urls";

describe("getLinkUrl", () => {
  it.each([
    ["shop.com/x", "https://shop.com/x"],
    ["  store.example/sale  ", "https://store.example/sale"],
    ["https://shop.com/x", "https://shop.com/x"],
  ])("accepts %j", (input, expected) => {
    expect(getLinkUrl(input)).toBe(expected);
  });

  it.each(["", "   ", "not a link", "shop .com", "nodot"])("rejects %j", (input) => {
    expect(getLinkUrl(input)).toBeNull();
  });
});
