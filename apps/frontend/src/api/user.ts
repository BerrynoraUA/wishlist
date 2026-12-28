import type { SupabaseSession, SupabaseUser } from "@wishlist/backend/supabase";
import { supabaseBrowser } from "@/lib/supabase-browser";
import type { UserStatistics } from "./types/user";

/** Reads the stored session instead of asking the Auth server. The database checks the token. */
export async function getCurrentUser(): Promise<SupabaseUser | null> {
  const session = await getCurrentSession();
  return session?.user ?? null;
}

export async function getCurrentSession(): Promise<SupabaseSession | null> {
  const { data, error } = await supabaseBrowser.auth.getSession();

  if (error) throw error;

  return data.session ?? null;
}

export async function getMyStatistics(): Promise<UserStatistics> {
  const { data, error } = await supabaseBrowser.rpc("get_user_stats");

  if (error) throw error;

  return data[0];
}
