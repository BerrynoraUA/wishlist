import type { SupabaseSession, SupabaseUser } from "@wishlist/backend/supabase";
import { supabaseBrowser } from "@/lib/supabase-browser";
import type { UserStatistics } from "./types/user";

/** Read from the stored session, without a request. The database checks the token itself. */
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
