"use client";

import React, { createContext, useContext, useState, useEffect, useCallback, useMemo, useRef } from "react";
import { useAuth } from "@/context/AuthContext";
import { useToast } from "@/components/ui/Toast";
import { isSupabaseMode } from "@/lib/config/dataMode";
import type { SupabaseWishlistRepository } from "@/lib/supabase/commerceRepositories";

interface WishlistContextType {
  wishlistIds: string[];
  count: number;
  isWishlisted: (id: string) => boolean;
  toggleWishlist: (id: string, productTitle?: string) => boolean;
}

const WishlistContext = createContext<WishlistContextType | undefined>(undefined);

const STORAGE_KEY = "craftly_wishlist_v1";

// The Supabase repository (and supabase-js with it) loads on first use so it
// stays out of the initial bundle; guest wishlists never touch it at all.
let dbWishlistRepository: SupabaseWishlistRepository | null = null;
async function getDbWishlistRepository(): Promise<SupabaseWishlistRepository> {
  if (!dbWishlistRepository) {
    const { SupabaseWishlistRepository } = await import(
      "@/lib/supabase/commerceRepositories"
    );
    dbWishlistRepository = new SupabaseWishlistRepository();
  }
  return dbWishlistRepository;
}

export const WishlistProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [wishlistIds, setWishlistIds] = useState<string[]>([]);
  const [isInitialized, setIsInitialized] = useState(false);
  const { user, isAuthenticated } = useAuth();
  const { showToast } = useToast();
  const lastSyncedUserIdRef = useRef<string | null>(null);
  const skipNextRemoteSyncRef = useRef(false);
  const latestWishlistRef = useRef<string[]>(wishlistIds);
  latestWishlistRef.current = wishlistIds;

  // Load from localStorage on client mount (SSR-safe)
  useEffect(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          setWishlistIds(parsed);
        }
      }
    } catch {
      // ignore storage errors
    } finally {
      setIsInitialized(true);
    }
  }, []);

  // Save to localStorage when wishlist changes (guest copies only in Supabase mode)
  useEffect(() => {
    if (!isInitialized) return;
    if (isSupabaseMode() && isAuthenticated) return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(wishlistIds));
    } catch {
      // ignore storage quota errors
    }
  }, [wishlistIds, isInitialized, isAuthenticated]);

  // Supabase mode: merge the guest wishlist into the DB on login.
  useEffect(() => {
    if (!isSupabaseMode() || !isInitialized) return;

    if (!isAuthenticated || !user) {
      if (lastSyncedUserIdRef.current) {
        lastSyncedUserIdRef.current = null;
        setWishlistIds([]);
        try {
          localStorage.removeItem(STORAGE_KEY);
        } catch {
          // ignore storage errors
        }
      }
      return;
    }

    if (lastSyncedUserIdRef.current === user.id) return;
    lastSyncedUserIdRef.current = user.id;
    let cancelled = false;

    const mergeWishlist = async () => {
      try {
        const dbWishlistRepository = await getDbWishlistRepository();
        const merged = await dbWishlistRepository.merge(latestWishlistRef.current);
        if (cancelled) return;
        skipNextRemoteSyncRef.current = true;
        setWishlistIds(merged);
        // Guest copy is now safely merged into the database.
        try {
          localStorage.removeItem(STORAGE_KEY);
        } catch {
          // ignore storage errors
        }
      } catch (error) {
        lastSyncedUserIdRef.current = null;
        if (!cancelled) {
          console.error("[WishlistContext] Failed to merge wishlist:", error);
          showToast({
            type: "warning",
            title: "Wishlist sync failed",
            description: "Please try saving the item again.",
          });
        }
      }
    };

    void mergeWishlist();
    return () => {
      cancelled = true;
      lastSyncedUserIdRef.current = null;
    };
  }, [isInitialized, isAuthenticated, user, showToast]);

  // Supabase mode: optimistic toggles, debounced persistence.
  useEffect(() => {
    if (!isSupabaseMode() || !isInitialized) return;
    if (!isAuthenticated || !user) return;
    if (lastSyncedUserIdRef.current !== user.id) return;
    if (skipNextRemoteSyncRef.current) {
      skipNextRemoteSyncRef.current = false;
      return;
    }

    const timer = window.setTimeout(async () => {
      const dbWishlistRepository = await getDbWishlistRepository().catch(
        () => null
      );
      if (!dbWishlistRepository) return;
      try {
        await dbWishlistRepository.replace(wishlistIds);
      } catch (error) {
        console.error("[WishlistContext] Failed to persist wishlist:", error);
        try {
          setWishlistIds(await dbWishlistRepository.list());
        } catch {
          // Keep the optimistic state.
        }
      }
    }, 600);

    return () => window.clearTimeout(timer);
  }, [wishlistIds, isInitialized, isAuthenticated, user]);

  const isWishlisted = useCallback(
    (id: string) => wishlistIds.includes(id),
    [wishlistIds]
  );

  const toggleWishlist = useCallback(
    (id: string, productTitle?: string) => {
      let isAdded = false;

      setWishlistIds((prev) => {
        if (prev.includes(id)) {
          isAdded = false;
          return prev.filter((item) => item !== id);
        } else {
          isAdded = true;
          return [...prev, id];
        }
      });

      // Show immediate accessible toast feedback
      if (!wishlistIds.includes(id)) {
        showToast({
          type: "success",
          title: "Added to Wishlist",
          description: productTitle || "Item saved to your favorites.",
          duration: 2500,
        });
      } else {
        showToast({
          type: "info",
          title: "Removed from Wishlist",
          description: productTitle || "Item removed from favorites.",
          duration: 2000,
        });
      }

      return !wishlistIds.includes(id);
    },
    [wishlistIds, showToast]
  );

  const contextValue = useMemo(
    () => ({
      wishlistIds,
      count: wishlistIds.length,
      isWishlisted,
      toggleWishlist,
    }),
    [wishlistIds, isWishlisted, toggleWishlist]
  );

  return (
    <WishlistContext.Provider value={contextValue}>
      {children}
    </WishlistContext.Provider>
  );
};

export function useWishlist() {
  const context = useContext(WishlistContext);
  if (!context) {
    throw new Error("useWishlist must be used within a WishlistProvider");
  }
  return context;
}

