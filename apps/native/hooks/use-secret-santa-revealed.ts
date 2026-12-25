import { useAuth } from "@/providers/auth-provider";
import { SHOWCASE_ENABLED } from "@/lib/showcase/showcase-control";
import { PREFERENCE_KEYS, preferencesStorage } from "@/lib/storage";
import { useMMKVObject } from "react-native-mmkv";

const MAX_REMEMBERED_EVENTS = 50;

/**
 * Whether this person has watched the draw reveal their match in an event. Remembered per
 * device, so the match stays covered until they do, however late they first open the event.
 */
export function useSecretSantaRevealed(eventId: string) {
  const { user } = useAuth();
  const [eventIds = [], setEventIds] = useMMKVObject<string[]>(
    PREFERENCE_KEYS.secretSantaRevealed(user?.id ?? ""),
    preferencesStorage,
  );

  function markRevealed() {
    setEventIds((current = []) =>
      [...current.filter((id) => id !== eventId), eventId].slice(-MAX_REMEMBERED_EVENTS),
    );
  }

  // Store captures photograph the revealed match.
  return { revealed: SHOWCASE_ENABLED || eventIds.includes(eventId), markRevealed };
}
