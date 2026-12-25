import { useRevealSecretSantaMatch } from "@/hooks/use-secret-santa";
import { useAuth } from "@/providers/auth-provider";
import { SHOWCASE_ENABLED } from "@/lib/showcase/showcase-control";
import { PREFERENCE_KEYS, preferencesStorage } from "@/lib/storage";
import type { SecretSantaDetails } from "@wishlist/backend/types/secret-santa";
import * as React from "react";
import { useMMKVObject } from "react-native-mmkv";

const MAX_REMEMBERED_EVENTS = 50;

/**
 * Whether this person has watched the draw reveal their match in an event. Remembered on
 * their account, and on this device so a reveal watched offline sticks until it can be saved.
 */
export function useSecretSantaRevealed(eventId: string, details?: SecretSantaDetails) {
  const { user } = useAuth();
  const [eventIds = [], setEventIds] = useMMKVObject<string[]>(
    PREFERENCE_KEYS.secretSantaRevealed(user?.id ?? ""),
    preferencesStorage,
  );

  const revealedHere = eventIds.includes(eventId);

  const { mutate: saveReveal } = useRevealSecretSantaMatch();
  const unsaved =
    revealedHere && Boolean(details?.my_receiver) && details?.match_revealed === false;
  React.useEffect(() => {
    if (unsaved) saveReveal(eventId);
  }, [eventId, saveReveal, unsaved]);

  function markRevealed() {
    setEventIds((current = []) =>
      [...current.filter((id) => id !== eventId), eventId].slice(-MAX_REMEMBERED_EVENTS),
    );
  }

  // Store captures photograph the revealed match.
  return {
    revealed: SHOWCASE_ENABLED || revealedHere || Boolean(details?.match_revealed),
    markRevealed,
  };
}
