import { describe, expect, it } from "vitest";

import appJson from "../app.json";
import { APP_SHARE_TARGETS } from "./share-targets";

const shareQueries = appJson.expo.plugins.find(
  (plugin) => Array.isArray(plugin) && plugin[0] === "react-native-share",
)?.[1] as { ios: string[]; android: string[] } | undefined;

describe("wishlist share targets", () => {
  it.each(APP_SHARE_TARGETS)("declares $key so the installed check can see it", (target) => {
    expect(shareQueries?.ios).toContain(new URL(target.url).protocol.slice(0, -1));
    expect(shareQueries?.android).toContain(target.packageName);
  });
});
