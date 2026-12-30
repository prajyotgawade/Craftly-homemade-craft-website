import { User } from "@/types";
import { getSellerConfigByEmail, isAdminEmail } from "@/config/admins";
import { isSupabaseMode } from "@/lib/config/dataMode";

export interface AuthSession {
  user: User;
  expiresAt?: string;
}

export type AuthStateChangeCallback = (session: AuthSession | null) => void;

export interface AuthService {
  getSession(): Promise<AuthSession | null>;
  getCurrentUser(): Promise<User | null>;
  /**
   * Starts Google OAuth in Supabase mode and resolves to `null` while the
   * browser navigates away. Mock mode resolves with the demo user.
   */
  signInWithGoogle(options?: { next?: string }): Promise<User | null>;
  /**
   * MOCK ONLY — signs in as a configured admin/seller email so the /admin
   * panel can be exercised without a real identity provider. Supabase mode
   * rejects this method.
   */
  signInWithMockEmail(email: string): Promise<User>;
  signOut(): Promise<void>;
  onAuthStateChange(callback: AuthStateChangeCallback): () => void;
  updateProfile(updates: Partial<Pick<User, "name" | "phone" | "avatarUrl">>): Promise<User>;
}

const STORAGE_KEY = "craftly_user_session";

export const MOCK_DEFAULT_USER: User = {
  id: "usr_google_aditi_108",
  name: "Aditi Sharma",
  email: "aditi.sharma@gmail.com",
  phone: "9876543210",
  role: "customer",
  createdAt: "2026-01-15T10:30:00.000Z",
};

/**
 * MockAuthService persists a mock Google user session in localStorage.
 * Ready to be swapped with SupabaseAuthService in Phase 8 without UI changes.
 */
export class MockAuthService implements AuthService {
  private listeners = new Set<AuthStateChangeCallback>();

  private readStoredUser(): User | null {
    if (typeof window === "undefined") return null;

    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return null;
      return JSON.parse(raw) as User;
    } catch (e) {
      console.error("[MockAuthService] Failed to read user session:", e);
      return null;
    }
  }

  private notifyListeners(session: AuthSession | null): void {
    this.listeners.forEach((cb) => {
      try {
        cb(session);
      } catch (e) {
        console.error("[MockAuthService] Listener error:", e);
      }
    });
  }

  async getSession(): Promise<AuthSession | null> {
    const user = this.readStoredUser();
    if (!user) return null;
    return { user };
  }

  async getCurrentUser(): Promise<User | null> {
    const session = await this.getSession();
    return session?.user ?? null;
  }

  async signInWithGoogle(): Promise<User> {
    // Simulate network authentication roundtrip
    await new Promise((resolve) => setTimeout(resolve, 450));

    let userToSave = MOCK_DEFAULT_USER;

    if (typeof window !== "undefined") {
      // Preserve any customized profile saved previously, or seed default demo Google user
      const existing = this.readStoredUser();
      userToSave = existing || MOCK_DEFAULT_USER;
      localStorage.setItem(STORAGE_KEY, JSON.stringify(userToSave));
    }

    this.notifyListeners({ user: userToSave });
    return userToSave;
  }

  /**
   * MOCK ONLY — used by the demo access panel on /login. The email determines
   * the admin/seller role; Phase 8 replaces this with real OAuth + DB roles.
   */
  async signInWithMockEmail(email: string): Promise<User> {
    await new Promise((resolve) => setTimeout(resolve, 300));

    const normalizedEmail = email.trim().toLowerCase();
    const sellerConfig = getSellerConfigByEmail(normalizedEmail);
    const isAdmin = isAdminEmail(normalizedEmail);

    if (!sellerConfig && !isAdmin) {
      throw new Error("Use a configured demo admin or seller email to sign in.");
    }

    const role = isAdmin ? "admin" : "seller";
    const id = isAdmin
      ? "usr_demo_admin"
      : `usr_demo_${sellerConfig!.sellerId.replace(/^seller_/, "")}`;

    const userToSave: User = {
      id,
      name: isAdmin ? "Craftly Admin" : sellerConfig!.displayName,
      email: normalizedEmail,
      role,
      createdAt: new Date().toISOString(),
    };

    if (typeof window !== "undefined") {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(userToSave));
    }

    this.notifyListeners({ user: userToSave });
    return userToSave;
  }

  async signOut(): Promise<void> {
    await new Promise((resolve) => setTimeout(resolve, 200));
    if (typeof window !== "undefined") {
      localStorage.removeItem(STORAGE_KEY);
    }
    this.notifyListeners(null);
  }

  onAuthStateChange(callback: AuthStateChangeCallback): () => void {
    this.listeners.add(callback);

    const handleStorage = (event: StorageEvent) => {
      if (event.key !== STORAGE_KEY) return;
      const user = this.readStoredUser();
      callback(user ? { user } : null);
    };

    if (typeof window !== "undefined") {
      window.addEventListener("storage", handleStorage);
    }

    return () => {
      this.listeners.delete(callback);
      if (typeof window !== "undefined") {
        window.removeEventListener("storage", handleStorage);
      }
    };
  }

  async updateProfile(updates: Partial<Pick<User, "name" | "phone" | "avatarUrl">>): Promise<User> {
    await new Promise((resolve) => setTimeout(resolve, 200));

    const current = (await this.getCurrentUser()) || MOCK_DEFAULT_USER;
    const updated: User = {
      ...current,
      ...updates,
    };

    if (typeof window !== "undefined") {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
    }

    this.notifyListeners({ user: updated });
    return updated;
  }
}

/**
 * SupabaseAuthService — and the ~200 KB supabase-js runtime behind it — is
 * imported on first use so it never lands in a page's initial bundle. Every
 * method is async except `onAuthStateChange`, which subscribes as soon as
 * the implementation is ready; its unsubscribe is safe to call before that.
 */
function createLazySupabaseAuthService(): AuthService {
  let impl: Promise<AuthService> | null = null;
  const load = (): Promise<AuthService> => {
    if (!impl) {
      impl = import("./supabaseAuthService").then(
        (m) => new m.SupabaseAuthService()
      );
    }
    return impl;
  };

  return {
    getSession: () => load().then((s) => s.getSession()),
    getCurrentUser: () => load().then((s) => s.getCurrentUser()),
    signInWithGoogle: (options) => load().then((s) => s.signInWithGoogle(options)),
    signInWithMockEmail: (email) => load().then((s) => s.signInWithMockEmail(email)),
    signOut: () => load().then((s) => s.signOut()),
    updateProfile: (updates) => load().then((s) => s.updateProfile(updates)),
    onAuthStateChange: (callback) => {
      let detach: (() => void) | undefined;
      let disposed = false;
      void load()
        .then((s) => {
          if (!disposed) detach = s.onAuthStateChange(callback);
        })
        .catch((error) => {
          console.error("[authService] Failed to attach auth listener:", error);
        });
      return () => {
        disposed = true;
        detach?.();
        detach = undefined;
      };
    },
  };
}

export const authService: AuthService = isSupabaseMode()
  ? createLazySupabaseAuthService()
  : new MockAuthService();
