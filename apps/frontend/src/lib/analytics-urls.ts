const URL_PROPERTIES = new Set([
  "$current_url",
  "$referrer",
  "$initial_current_url",
  "$initial_referrer",
  "$session_entry_url",
  "$session_entry_referrer",
]);

/**
 * Drops the query and hash from page URLs. `/share?token=` opens a private wishlist, and
 * `redirect_to` can carry that link through sign-in. PostHog reads campaign parameters into
 * their own properties, so attribution is kept.
 */
export function redactAnalyticsUrls(properties: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(properties).map(([key, value]) => {
      if (URL_PROPERTIES.has(key) && typeof value === "string") {
        return [key, value.split(/[?#]/, 1)[0]];
      }
      if ((key === "$set" || key === "$set_once") && value && typeof value === "object") {
        return [key, redactAnalyticsUrls({ ...value })];
      }
      return [key, value];
    }),
  );
}
