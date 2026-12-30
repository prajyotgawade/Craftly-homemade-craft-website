import { cookies } from "next/headers";
import { createServerClient } from "@supabase/ssr";
import type { SupabaseClient, User as SupabaseUser } from "@supabase/supabase-js";
import type { Database } from "@/types/database";
import { getSupabaseEnv } from "./env";

export type ProfileRow = Database["public"]["Tables"]["profiles"]["Row"];
export type SellerRow = Database["public"]["Tables"]["sellers"]["Row"];

/**
 * Cookie-aware Supabase client for server components, route handlers and
 * server actions. Always create a new client per request.
 */
export function createSupabaseServerClient(): SupabaseClient<Database> {
  const cookieStore = cookies();
  const { url, anonKey } = getSupabaseEnv();

  return createServerClient<Database>(url, anonKey, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          cookiesToSet.forEach(({ name, value, options }) =>
            cookieStore.set(name, value, options)
          );
        } catch {
          // Server Components cannot write cookies. Middleware refreshes the
          // session on every request, so this is safe to ignore here.
        }
      },
    },
  });
}

export interface ServerAuthContext {
  supabase: SupabaseClient<Database>;
  authUser: SupabaseUser;
  profile: ProfileRow;
  seller: SellerRow | null;
  role: ProfileRow["role"];
}

/**
 * Resolves the signed-in user plus their DB-owned role and seller account.
 * Returns null when there is no valid session.
 */
export async function getServerAuthContext(): Promise<ServerAuthContext | null> {
  const supabase = createSupabaseServerClient();
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();

  if (error || !user) return null;

  const { data: profile } = await supabase
    .from("profiles")
    .select("*")
    .eq("id", user.id)
    .maybeSingle();

  if (!profile) {
    // The database trigger normally creates this row on first sign-in. Treat a
    // missing profile as a plain customer rather than trusting client metadata.
    const fallback: ProfileRow = {
      id: user.id,
      name:
        (user.user_metadata?.full_name as string | undefined) ||
        user.email?.split("@")[0] ||
        "Craftly Customer",
      email: (user.email || "").toLowerCase(),
      avatar_url:
        (user.user_metadata?.avatar_url as string | undefined) || null,
      phone: null,
      role: "customer",
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };
    return {
      supabase,
      authUser: user,
      profile: fallback,
      seller: null,
      role: "customer",
    };
  }

  let seller: SellerRow | null = null;
  if (profile.role === "seller") {
    const { data } = await supabase
      .from("sellers")
      .select("*")
      .eq("profile_id", user.id)
      .maybeSingle();
    seller = data ?? null;
  }

  return {
    supabase,
    authUser: user,
    profile,
    seller,
    role: profile.role,
  };
}
