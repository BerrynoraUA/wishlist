import { AgeBlockedScreen } from "@/components/age-gate/age-blocked-screen";
import { MarkAppReady } from "@/components/splash/animated-splash";
import { readAgeGateStatus, updateAgeGateStatus } from "@/lib/age-gate";
import { SHOWCASE_ENABLED } from "@/lib/showcase/showcase-control";
import { useEffect, useState, type ReactNode } from "react";

/** The store may be slow to answer. A late answer still blocks. */
const FIRST_CHECK_TIMEOUT_MS = 3000;

/**
 * Wraps analytics and sign-in, so neither starts for someone under 13. The first launch
 * waits behind the splash for the check; later launches run it in the background.
 */
export function AgeGate({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState(() => (SHOWCASE_ENABLED ? "cleared" : readAgeGateStatus()));

  useEffect(() => {
    if (SHOWCASE_ENABLED || readAgeGateStatus() === "cleared") return;

    let active = true;
    const timeout = setTimeout(
      () => setStatus((current) => current ?? "recheck"),
      FIRST_CHECK_TIMEOUT_MS,
    );
    void updateAgeGateStatus().then((nextStatus) => {
      if (active) setStatus(nextStatus);
    });

    return () => {
      active = false;
      clearTimeout(timeout);
    };
  }, []);

  if (status === null) return null;
  if (status !== "blocked") return children;

  return (
    <>
      <MarkAppReady />
      <AgeBlockedScreen />
    </>
  );
}
