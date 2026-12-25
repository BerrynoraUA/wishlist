"use client";

import { useSyncExternalStore } from "react";
import { useCurrentUserId } from "@/hooks/use-user";

const MAX_REMEMBERED_EVENTS = 50;
const CHANGE_EVENT = "wishlane:secret-santa-revealed";

const storageKey = (userId: string) => `wishlane.secretSantaRevealed.${userId}`;

/** For browsers that block storage: the reveal still sticks until the page is reloaded. */
const memory = new Map<string, string>();

function readRaw(userId: string) {
  try {
    return window.localStorage.getItem(storageKey(userId)) ?? memory.get(userId) ?? "[]";
  } catch {
    return memory.get(userId) ?? "[]";
  }
}

function parseIds(raw: string): string[] {
  try {
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((id) => typeof id === "string") : [];
  } catch {
    return [];
  }
}

function subscribe(onChange: () => void) {
  window.addEventListener(CHANGE_EVENT, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(CHANGE_EVENT, onChange);
    window.removeEventListener("storage", onChange);
  };
}

/**
 * Whether this person has watched the draw reveal their match in an event, remembered per
 * browser. `undefined` until we know who is signed in.
 */
export function useSecretSantaRevealed(eventId: string) {
  const { data: userId } = useCurrentUserId();
  const raw = useSyncExternalStore(
    subscribe,
    () => (userId ? readRaw(userId) : null),
    () => null,
  );

  function markRevealed() {
    if (!userId) return;
    const ids = parseIds(readRaw(userId)).filter((id) => id !== eventId);
    const next = JSON.stringify([...ids, eventId].slice(-MAX_REMEMBERED_EVENTS));
    memory.set(userId, next);
    try {
      window.localStorage.setItem(storageKey(userId), next);
    } catch {
      // Kept in memory above.
    }
    window.dispatchEvent(new Event(CHANGE_EVENT));
  }

  return { revealed: raw === null ? undefined : parseIds(raw).includes(eventId), markRevealed };
}
