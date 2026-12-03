import { describe, expect, it } from "vitest";
import { isNetInfoOnline } from "./net-info";

describe("native connectivity", () => {
  it.each([
    { isConnected: true, isInternetReachable: false, online: true },
    { isConnected: true, isInternetReachable: null, online: true },
    { isConnected: null, isInternetReachable: null, online: true },
    { isConnected: false, isInternetReachable: true, online: false },
  ])(
    "reports online=$online with connection=$isConnected and reachability=$isInternetReachable",
    ({ online, ...state }) => {
      expect(isNetInfoOnline(state)).toBe(online);
    },
  );
});
