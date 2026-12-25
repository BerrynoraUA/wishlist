import {
  isEligibleForAgeFeaturesAsync,
  requestAgeRangeAsync,
  requestAgeSignalsAccessAsync,
  type AgeRangeResponse,
} from "expo-age-range";
import { debugError } from "@/lib/debug-log";
import { preferencesStorage } from "@/lib/storage";

/**
 * Age check for regions whose law makes the store share the user's age range, such as
 * California's Digital Age Assurance Act (Civil Code 1798.500). Under-13s are blocked.
 *
 * The OS decides where the law applies. Never ask anyone else: they would see a sharing
 * prompt, and California bars requesting a signal that no law requires.
 *
 * The age range must not leave the device. Google's terms and California law both forbid
 * using it for analytics, so do not log it or send it to PostHog.
 */

const MINIMUM_AGE = 13;
const STORAGE_KEY = "ageGate.status";

type AgeCheckResult = "under-minimum" | "old-enough" | "declined" | "unknown";

/**
 * - `blocked`: under 13. Checked again on each launch, in case the range has changed.
 * - `cleared`: the check is finished and never runs again.
 * - `recheck`: no answer yet, usually because no law applies. Checked again on each launch
 *   without holding up the app, because the region or the account can change.
 */
export type AgeGateStatus = "blocked" | "cleared" | "recheck";

/** `null` until the first check on this install has finished. */
export function readAgeGateStatus(): AgeGateStatus | null {
  const stored = preferencesStorage.getString(STORAGE_KEY);
  return stored === "blocked" || stored === "cleared" || stored === "recheck" ? stored : null;
}

/** Runs the check and saves the outcome. Never rejects. */
export async function updateAgeGateStatus(): Promise<AgeGateStatus> {
  const result = await checkAge().catch((error): AgeCheckResult => {
    if (hasCode(error, "ERR_AGE_RANGE_USER_DECLINED")) return "declined";
    debugError("Age check failed", error);
    return "unknown";
  });
  const status = nextStatus(readAgeGateStatus(), result);
  preferencesStorage.set(STORAGE_KEY, status);
  return status;
}

async function checkAge(): Promise<AgeCheckResult> {
  // `null` means the OS is too old to say.
  if ((await isEligibleForAgeFeaturesAsync()) !== true) return "unknown";

  // Android only; `null` on iOS.
  const access = await requestAgeSignalsAccessAsync();
  if (access !== null && access !== "SHARED") return "unknown";

  // The four brackets California defines.
  return classify(
    await requestAgeRangeAsync({ threshold1: MINIMUM_AGE, threshold2: 16, threshold3: 18 }),
  );
}

function classify({ lowerBound, upperBound }: AgeRangeResponse): AgeCheckResult {
  if (lowerBound !== null && lowerBound >= MINIMUM_AGE) return "old-enough";
  // iOS leaves out the lower bound for the youngest range; Android reports 0 to 12.
  if (upperBound !== null && upperBound <= MINIMUM_AGE) return "under-minimum";
  return "unknown";
}

function nextStatus(current: AgeGateStatus | null, result: AgeCheckResult): AgeGateStatus {
  if (result === "under-minimum") return "blocked";
  if (result === "old-enough") return "cleared";
  // Only a known age lifts a block, so going offline or declining does not get around it.
  if (current === "blocked") return "blocked";
  return result === "declined" ? "cleared" : "recheck";
}

function hasCode(error: unknown, code: string) {
  return typeof error === "object" && error !== null && "code" in error && error.code === code;
}
