import { beforeEach, describe, expect, it, vi } from "vitest";
import { readAgeGateStatus, updateAgeGateStatus } from "./age-gate";

const { store, isEligible, requestAccess, requestRange } = vi.hoisted(() => ({
  store: new Map<string, string>(),
  isEligible: vi.fn(),
  requestAccess: vi.fn(),
  requestRange: vi.fn(),
}));
vi.mock("expo-age-range", () => ({
  isEligibleForAgeFeaturesAsync: isEligible,
  requestAgeSignalsAccessAsync: requestAccess,
  requestAgeRangeAsync: requestRange,
}));
vi.mock("@/lib/debug-log", () => ({ debugError: vi.fn() }));
vi.mock("@/lib/storage", () => ({
  preferencesStorage: {
    getString: (key: string) => store.get(key),
    set: (key: string, value: string) => store.set(key, value),
  },
}));

const declined = Object.assign(new Error("declined"), { code: "ERR_AGE_RANGE_USER_DECLINED" });

beforeEach(() => {
  vi.resetAllMocks();
  store.clear();
  isEligible.mockResolvedValue(true);
  requestAccess.mockResolvedValue(null);
});

describe("age gate", () => {
  it.each([false, null])("never asks for an age when eligibility is %s", async (eligible) => {
    isEligible.mockResolvedValue(eligible);

    expect(await updateAgeGateStatus()).toBe("recheck");
    expect(requestAccess).not.toHaveBeenCalled();
    expect(requestRange).not.toHaveBeenCalled();
  });

  it.each([
    ["iOS under 13", null, 12, "blocked"],
    ["iOS under 13, bound given as the threshold", null, 13, "blocked"],
    ["Android under 13", 0, 12, "blocked"],
    ["13 to 15", 13, 15, "cleared"],
    ["adult", 18, null, "cleared"],
    ["no bounds", null, null, "recheck"],
  ])("%s", async (_name, lowerBound, upperBound, status) => {
    requestRange.mockResolvedValue({ lowerBound, upperBound });

    expect(await updateAgeGateStatus()).toBe(status);
    expect(readAgeGateStatus()).toBe(status);
  });

  it.each(["NOT_SHARED", "VERIFICATION_REQUIRED"])("lets %s users in", async (access) => {
    requestAccess.mockResolvedValue(access);

    expect(await updateAgeGateStatus()).toBe("recheck");
    expect(requestRange).not.toHaveBeenCalled();
  });

  it("reads the age range once Android reports it is shared", async () => {
    requestAccess.mockResolvedValue("SHARED");
    requestRange.mockResolvedValue({ lowerBound: 0, upperBound: 12 });

    expect(await updateAgeGateStatus()).toBe("blocked");
  });

  it("does not ask again after the user declines", async () => {
    requestRange.mockRejectedValue(declined);
    expect(await updateAgeGateStatus()).toBe("cleared");
  });

  it("lifts a block only when the shared age is 13 or over", async () => {
    requestRange.mockResolvedValue({ lowerBound: 0, upperBound: 12 });
    await updateAgeGateStatus();

    requestRange.mockRejectedValue(new Error("offline"));
    expect(await updateAgeGateStatus()).toBe("blocked");
    requestRange.mockRejectedValue(declined);
    expect(await updateAgeGateStatus()).toBe("blocked");
    isEligible.mockResolvedValueOnce(false);
    expect(await updateAgeGateStatus()).toBe("blocked");

    requestRange.mockResolvedValue({ lowerBound: 13, upperBound: 15 });
    expect(await updateAgeGateStatus()).toBe("cleared");
  });
});
