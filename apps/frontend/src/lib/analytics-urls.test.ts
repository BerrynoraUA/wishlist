import { expect, it } from "vitest";
import { redactAnalyticsUrls } from "./analytics-urls";

it("keeps share tokens out of analytics, including person properties and return links", () => {
  const redacted = redactAnalyticsUrls({
    $current_url: "https://wishlane.example/share?token=secret",
    $referrer: "$direct",
    $session_entry_url: "https://wishlane.example/login?redirect_to=%2Fshare%3Ftoken%3Dsecret",
    $set_once: { $initial_current_url: "https://wishlane.example/share?token=secret#top" },
    $utm_source: "newsletter",
  });

  expect(redacted).toEqual({
    $current_url: "https://wishlane.example/share",
    $referrer: "$direct",
    $session_entry_url: "https://wishlane.example/login",
    $set_once: { $initial_current_url: "https://wishlane.example/share" },
    $utm_source: "newsletter",
  });
});
