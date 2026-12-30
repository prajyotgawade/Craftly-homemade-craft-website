/**
 * Service-role Supabase client for payment webhooks and cron jobs.
 *
 * These requests arrive without a browser session, so they cannot use the
 * cookie-aware client. The service-role key is server-only and never leaves
 * this module; callers must still verify the gateway signature before
 * trusting anything, and the SQL engine re-checks every rule regardless.
 *
 * Returns null when the key is not configured, so callers can fail with a
 * clear message instead of silently writing as `anon`.
 */

import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database";
import { getServiceRoleKey } from "./config";

export function createPaymentServiceClient(): SupabaseClient<Database> | null {
  const serviceRoleKey = getServiceRoleKey();
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  if (!serviceRoleKey || !url) return null;

  return createClient<Database>(url, serviceRoleKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
}
