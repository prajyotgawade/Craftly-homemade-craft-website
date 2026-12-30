"use client";

import type { User as SupabaseUser } from "@supabase/supabase-js";
import type { User } from "@/types";
import type { Database } from "@/types/database";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { getSiteUrl } from "@/lib/supabase/env";
import { sanitizeNextPath } from "./redirect";
import type {
  AuthService,
  AuthSession,
  AuthStateChangeCallback,
} from "./authService";

type ProfileRow = Database["public"]["Tables"]["profiles"]["Row"];

function fallbackName(authUser: SupabaseUser): string {
  const metadata = authUser.user_metadata || {};
  return (
    (metadata.full_name as string | undefined) ||
    (metadata.name as string | undefined) ||
    authUser.email?.split("@")[0] ||
    "Craftly Customer"
  );
}

function fallbackAvatar(authUser: SupabaseUser): string | undefined {
  const metadata = authUser.user_metadata || {};
  return (
    (metadata.avatar_url as string | undefined) ||
    (metadata.picture as string | undefined)
  );
}

/**
 * Real Google OAuth via Supabase. The role is always read from `profiles`,
 * never from user-editable metadata or localStorage.
 */
export class SupabaseAuthService implements AuthService {
  private listeners = new Set<AuthStateChangeCallback>();
  private authListenerAttached = false;

  private get client() {
    return getSupabaseBrowserClient();
  }

  private attachAuthListener(): void {
    if (this.authListenerAttached) return;
    this.authListenerAttached = true;

    this.client.auth.onAuthStateChange((_event, session) => {
      // Never call other Supabase methods directly inside this callback.
      // Deferring avoids the documented auth-client deadlock.
      if (!session?.user) {
        this.notify(null);
        return;
      }

      const authUser = session.user;
      setTimeout(() => {
        void this.mapUser(authUser)
          .then((user) => this.notify({ user }))
          .catch((error) => {
            console.error("[SupabaseAuthService] Failed to load profile:", error);
            this.notify(null);
          });
      }, 0);
    });
  }

  private notify(session: AuthSession | null): void {
    this.listeners.forEach((callback) => {
      try {
        callback(session);
      } catch (error) {
        console.error("[SupabaseAuthService] Listener error:", error);
      }
    });
  }

  /** Loads the DB profile and, for sellers, their seller account. */
  private async mapUser(authUser: SupabaseUser): Promise<User> {
    const { data: profile } = await this.client
      .from("profiles")
      .select("*")
      .eq("id", authUser.id)
      .maybeSingle<ProfileRow>();

    const role = profile?.role ?? "customer";
    let sellerId: string | undefined;
    let sellerName: string | undefined;

    if (role === "seller") {
      const { data: seller } = await this.client
        .from("sellers")
        .select("id, display_name")
        .eq("profile_id", authUser.id)
        .maybeSingle();
      if (seller) {
        sellerId = seller.id;
        sellerName = seller.display_name;
      }
    }

    return {
      id: authUser.id,
      email: (profile?.email || authUser.email || "").toLowerCase(),
      name: profile?.name || fallbackName(authUser),
      phone: profile?.phone || undefined,
      avatarUrl: profile?.avatar_url || fallbackAvatar(authUser),
      role,
      createdAt: profile?.created_at || authUser.created_at,
      sellerId,
      sellerName,
    };
  }

  async getSession(): Promise<AuthSession | null> {
    try {
      const {
        data: { session },
      } = await this.client.auth.getSession();
      if (!session?.user) return null;

      const user = await this.mapUser(session.user);
      // A seller whose seller row is missing cannot use the seller studio.
      if (user.role === "seller" && !user.sellerId) {
        return { user: { ...user, role: "customer" } };
      }
      return { user };
    } catch (error) {
      console.error("[SupabaseAuthService] Failed to restore session:", error);
      return null;
    }
  }

  async getCurrentUser(): Promise<User | null> {
    const session = await this.getSession();
    return session?.user ?? null;
  }

  async signInWithGoogle(options?: { next?: string }): Promise<User | null> {
    const next = sanitizeNextPath(options?.next, "/account");
    const redirectTo = `${getSiteUrl()}/auth/callback?next=${encodeURIComponent(
      next
    )}`;

    const { error } = await this.client.auth.signInWithOAuth({
      provider: "google",
      options: {
        redirectTo,
        queryParams: { prompt: "select_account" },
      },
    });

    if (error) throw new Error(error.message);

    // The browser is navigating to Google. `null` tells the UI that no local
    // session exists yet; the /auth/callback route completes sign-in.
    return null;
  }

  async signInWithMockEmail(): Promise<User> {
    throw new Error(
      "Demo sign-in is only available when NEXT_PUBLIC_DATA_MODE=mock."
    );
  }

  async signOut(): Promise<void> {
    const { error } = await this.client.auth.signOut();
    if (error) throw new Error(error.message);
    this.notify(null);
  }

  onAuthStateChange(callback: AuthStateChangeCallback): () => void {
    this.attachAuthListener();
    this.listeners.add(callback);
    return () => {
      this.listeners.delete(callback);
    };
  }

  async updateProfile(
    updates: Partial<Pick<User, "name" | "phone" | "avatarUrl">>
  ): Promise<User> {
    const {
      data: { user: authUser },
    } = await this.client.auth.getUser();
    if (!authUser) throw new Error("Please sign in again.");

    const payload: Database["public"]["Tables"]["profiles"]["Update"] = {};
    if (updates.name !== undefined) payload.name = updates.name;
    if (updates.phone !== undefined) payload.phone = updates.phone;
    if (updates.avatarUrl !== undefined) payload.avatar_url = updates.avatarUrl;

    if (Object.keys(payload).length > 0) {
      const { error } = await this.client
        .from("profiles")
        .update(payload)
        .eq("id", authUser.id);
      if (error) throw new Error(error.message);
    }

    const user = await this.mapUser(authUser);
    this.notify({ user });
    return user;
  }
}
