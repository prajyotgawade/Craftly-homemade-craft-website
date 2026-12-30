"use client";

import React, {
  createContext,
  useContext,
  useState,
  useEffect,
  useCallback,
} from "react";
import { User } from "@/types";
import { authService } from "@/lib/auth/authService";
import { isSupabaseMode } from "@/lib/config/dataMode";

/**
 * Anonymous browsers (no Supabase session cookie) skip the immediate session
 * bootstrap: the signed-out UI resolves instantly, while the library that
 * reads real sessions loads a few seconds later — or on demand the moment a
 * sign-in method is called. This keeps the auth stack out of every first
 * view for visitors who are only browsing.
 */
const AUTH_BOOTSTRAP_DELAY_MS = 3000;

function hasSupabaseSessionCookie(): boolean {
  try {
    return document.cookie
      .split("; ")
      .some((part) => part.startsWith("sb-"));
  } catch {
    // Cookie access denied — assume a session may exist and bootstrap now.
    return true;
  }
}

export type AuthStatus = "loading" | "authenticated" | "unauthenticated";

export interface AuthContextValue {
  user: User | null;
  status: AuthStatus;
  isAuthenticated: boolean;
  /** Starts Google OAuth. `null` means the browser is redirecting. */
  signIn: (options?: { next?: string }) => Promise<User | null>;
  signInWithGoogle: (options?: { next?: string }) => Promise<User | null>;
  /** MOCK ONLY — demo admin/seller access for the Phase 7 panel. */
  signInWithMockEmail: (email: string) => Promise<User>;
  signOut: () => Promise<void>;
  updateProfile: (
    updates: Partial<Pick<User, "name" | "phone" | "avatarUrl">>
  ) => Promise<User>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const [user, setUser] = useState<User | null>(null);
  const [status, setStatus] = useState<AuthStatus>("loading");

  useEffect(() => {
    let isCancelled = false;
    let unsubscribe: (() => void) | undefined;
    let bootstrapTimer: number | undefined;

    const start = () => {
      authService
        .getSession()
        .then((session) => {
          if (!isCancelled) {
            if (session?.user) {
              setUser(session.user);
              setStatus("authenticated");
            } else {
              setUser(null);
              setStatus("unauthenticated");
            }
          }
        })
        .catch((err) => {
          console.error("[AuthProvider] Error reading session:", err);
          if (!isCancelled) {
            setUser(null);
            setStatus("unauthenticated");
          }
        });

      unsubscribe = authService.onAuthStateChange((session) => {
        if (isCancelled) return;
        if (session?.user) {
          setUser(session.user);
          setStatus("authenticated");
        } else {
          setUser(null);
          setStatus("unauthenticated");
        }
      });
    };

    if (isSupabaseMode() && !hasSupabaseSessionCookie()) {
      // No session cookie means no session to read: show the signed-out UI
      // immediately and load the auth library only after the first view has
      // settled (or as soon as a sign-in method is invoked).
      setUser(null);
      setStatus("unauthenticated");
      bootstrapTimer = window.setTimeout(() => {
        if (!isCancelled) start();
      }, AUTH_BOOTSTRAP_DELAY_MS);
    } else {
      start();
    }

    return () => {
      isCancelled = true;
      if (bootstrapTimer !== undefined) window.clearTimeout(bootstrapTimer);
      unsubscribe?.();
    };
  }, []);

  const signInWithGoogle = useCallback(
    async (options?: { next?: string }): Promise<User | null> => {
      try {
        const loggedInUser = await authService.signInWithGoogle(options);
        if (loggedInUser) {
          setUser(loggedInUser);
          setStatus("authenticated");
        }
        return loggedInUser;
      } catch (error) {
        setStatus("unauthenticated");
        throw error;
      }
    },
    []
  );

  const signInWithMockEmail = useCallback(async (email: string): Promise<User> => {
    try {
      const loggedInUser = await authService.signInWithMockEmail(email);
      setUser(loggedInUser);
      setStatus("authenticated");
      return loggedInUser;
    } catch (error) {
      setStatus("unauthenticated");
      throw error;
    }
  }, []);

  const signOut = useCallback(async (): Promise<void> => {
    try {
      await authService.signOut();
      setUser(null);
      setStatus("unauthenticated");
    } catch (error) {
      setStatus(user ? "authenticated" : "unauthenticated");
      throw error;
    }
  }, [user]);

  const updateProfile = useCallback(
    async (
      updates: Partial<Pick<User, "name" | "phone" | "avatarUrl">>
    ): Promise<User> => {
      const updated = await authService.updateProfile(updates);
      setUser(updated);
      return updated;
    },
    []
  );

  return (
    <AuthContext.Provider
      value={{
        user,
        status,
        isAuthenticated: status === "authenticated" && user !== null,
        signIn: signInWithGoogle,
        signInWithGoogle,
        signInWithMockEmail,
        signOut,
        updateProfile,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return context;
}
