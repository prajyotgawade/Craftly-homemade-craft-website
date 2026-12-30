import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database";
import { getSupabaseEnv } from "./env";

let publicClient: SupabaseClient<Database> | null = null;

/**
 * Stateless anon client for public catalog reads.
 *
 * Catalog rows are readable by `anon` under RLS, so this client can be used
 * safely from both server components and client components. It deliberately
 * carries no session: user-specific data always goes through the cookie-aware
 * browser/server clients instead.
 */
export function getSupabasePublicClient(): SupabaseClient<Database> {
  if (!publicClient) {
    const { url, anonKey } = getSupabaseEnv();
    publicClient = createClient<Database>(url, anonKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
      },
    });
  }
  return publicClient;
}
