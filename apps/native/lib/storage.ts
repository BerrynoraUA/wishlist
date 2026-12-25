import { debugError } from "@/lib/debug-log";
import { createMMKV } from "react-native-mmkv";
import { getSupabaseStoragePath } from "@/lib/storage-url";
import { supabase } from "@wishlist/backend/supabase/native";

/**
 * On-device, synchronous key-value store for local app preferences.
 *
 * Backed by MMKV. Use this for lightweight UI preferences that should persist
 * across launches but do not need to sync to the server (those belong in
 * `user_settings` via `useSettings`).
 */
export const preferencesStorage = createMMKV({ id: "wishlist.preferences" });

export const PREFERENCE_KEYS = {
  /** When `false`, all app haptic feedback is muted. Defaults to enabled. */
  hapticsEnabled: "preferences.hapticsEnabled",
  /** When `true`, the floating back button on detail screens is hidden. */
  hideBackButton: "preferences.hideBackButton",
  /** When `true`, the Feature Ideas intro card is hidden. */
  featureIdeasIntroDismissed: "preferences.featureIdeasIntroDismissed",
  /**
   * Per-user mirror of `profile.userGuideStep` reaching the final step. Read
   * synchronously at mount so the user guide can skip initialising entirely; the
   * profile stays the source of truth.
   */
  userGuideCompleted: (userId: string) => `preferences.userGuideCompleted.${userId}`,
  /** Per-user JSON list of Secret Santa event ids whose match was revealed by the draw animation. */
  secretSantaRevealed: (userId: string) => `preferences.secretSantaCelebrated.${userId}`,
  /** Which design an item was last wrapped or boxed with, so undoing can play it back. */
  giftDesign: (packaging: string, itemId: string) =>
    `preferences.giftDesign.${packaging}.${itemId}`,
} as const;

/**
 * Best-effort cleanup of an image the user replaced or abandoned. Never throws: the save
 * that orphaned the file already succeeded, and a leftover file costs only storage.
 */
export async function removeOwnedStorageImage(bucket: string, imageUrl: string | null | undefined) {
  const path = getSupabaseStoragePath(imageUrl, bucket);
  if (!path) return;
  try {
    const { error } = await supabase.storage.from(bucket).remove([path]);
    if (error) throw error;
  } catch (error) {
    debugError("Failed to remove owned storage image", error);
  }
}
