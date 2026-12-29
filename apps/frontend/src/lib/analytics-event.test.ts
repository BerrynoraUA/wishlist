import { expect, it } from "vitest";
import { redactAnalyticsEvent } from "./analytics-event";

const SHARE = "https://wishlane.example/share?token=secret";

it("keeps share tokens out of every part of an analytics event", () => {
  const event = redactAnalyticsEvent({
    uuid: "1",
    event: "$autocapture",
    properties: {
      $current_url: `${SHARE}&utm_source=mail#top`,
      $session_entry_url: `https://wishlane.example/login?redirect_to=${encodeURIComponent("/share?token=secret")}`,
      $elements_chain: `a:attr__href="/register?redirect_to=%2Fshare%3Ftoken%3Dsecret"nth-child="1"`,
      $external_click_url: `https://chat.example/?text=${encodeURIComponent(encodeURIComponent(SHARE))}`,
      $heatmap_data: { [SHARE]: [{ x: 1 }] },
      $set: { last_page: SHARE },
    },
    $set: { $current_url: SHARE },
    $set_once: { $initial_current_url: SHARE },
  });

  expect(JSON.stringify(event)).not.toContain("secret");
  expect(event.properties.$current_url).toBe(
    "https://wishlane.example/share?token=redacted&utm_source=mail#top",
  );
  expect(event.properties.$elements_chain).toContain('nth-child="1"');
});

it("leaves the rest of the event as it was", () => {
  const event = {
    uuid: "1",
    event: "$pageview",
    properties: {
      token: "phc_project",
      $referrer: "$direct",
      count: 2,
      at: new Date(0),
      none: null,
    },
  };
  expect(redactAnalyticsEvent(event)).toEqual(event);
});
