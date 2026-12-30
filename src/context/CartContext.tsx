"use client";

import React, {
  createContext,
  useContext,
  useReducer,
  useEffect,
  useMemo,
  useCallback,
  useRef,
} from "react";
import { Product, CartItem, CartSummary } from "@/types";
import { calculateCartSummary } from "@/lib/cartMath";
import { useAuth } from "@/context/AuthContext";
import { useToast } from "@/components/ui/Toast";
import { useStoreSettings } from "@/hooks/useStoreSettings";
import { isSupabaseMode } from "@/lib/config/dataMode";
import { normalizeImageAssets } from "@/lib/images";
import type { SupabaseCartRepository } from "@/lib/supabase/commerceRepositories";
import { maxCartQuantities } from "@/lib/cartMerge";
import { productRepository } from "@/lib/repositories/productRepository";

const CART_STORAGE_KEY = "craftly_cart_v1";

// The Supabase repository (and supabase-js with it) loads on first use so it
// stays out of the initial bundle; guest carts never touch it at all.
let dbCartRepository: SupabaseCartRepository | null = null;
async function getDbCartRepository(): Promise<SupabaseCartRepository> {
  if (!dbCartRepository) {
    const { SupabaseCartRepository } = await import(
      "@/lib/supabase/commerceRepositories"
    );
    dbCartRepository = new SupabaseCartRepository();
  }
  return dbCartRepository;
}

function buildCartItem(product: Product, quantity: number): CartItem {
  const maxAllowed = Math.max(1, Math.min(product.stock || 10, 10));
  const capped = Math.min(Math.max(1, quantity), maxAllowed);
  return {
    id: `cart_${product.id}`,
    productId: product.id,
    product,
    quantity: capped,
    unitPrice: product.price,
    totalPrice: capped * product.price,
  };
}

interface CartState {
  items: CartItem[];
  isInitialized: boolean;
}

type CartAction =
  | { type: "INIT"; payload: CartItem[] }
  | { type: "ADD_ITEM"; payload: { product: Product; quantity: number } }
  | { type: "REMOVE_ITEM"; payload: { productId: string } }
  | { type: "UPDATE_QTY"; payload: { productId: string; quantity: number } }
  | { type: "CLEAR" };

interface CartContextType extends CartSummary {
  items: CartItem[];
  isInitialized: boolean;
  addItem: (product: Product, quantity?: number) => void;
  removeItem: (productId: string) => void;
  updateQuantity: (productId: string, quantity: number) => void;
  clearCart: () => void;
  getItemQuantity: (productId: string) => number;
}

const CartContext = createContext<CartContextType | undefined>(undefined);

function cartReducer(state: CartState, action: CartAction): CartState {
  switch (action.type) {
    case "INIT":
      return {
        items: action.payload,
        isInitialized: true,
      };

    case "ADD_ITEM": {
      const { product, quantity } = action.payload;
      const maxAllowed = Math.min(product.stock || 10, 10);
      const existingIndex = state.items.findIndex((i) => i.productId === product.id);

      if (existingIndex > -1) {
        const existing = state.items[existingIndex];
        const newQty = Math.min(existing.quantity + quantity, maxAllowed);
        const updated = [...state.items];
        updated[existingIndex] = {
          ...existing,
          quantity: newQty,
          totalPrice: newQty * product.price,
        };
        return { ...state, items: updated };
      } else {
        const initialQty = Math.min(Math.max(1, quantity), maxAllowed);
        const newItem: CartItem = {
          id: `cart_${product.id}`,
          productId: product.id,
          product,
          quantity: initialQty,
          unitPrice: product.price,
          totalPrice: initialQty * product.price,
        };
        return { ...state, items: [...state.items, newItem] };
      }
    }

    case "REMOVE_ITEM":
      return {
        ...state,
        items: state.items.filter((i) => i.productId !== action.payload.productId),
      };

    case "UPDATE_QTY": {
      const { productId, quantity } = action.payload;
      if (quantity <= 0) {
        return {
          ...state,
          items: state.items.filter((i) => i.productId !== productId),
        };
      }

      return {
        ...state,
        items: state.items.map((item) => {
          if (item.productId === productId) {
            const maxAllowed = Math.min(item.product.stock || 10, 10);
            const clamped = Math.min(quantity, maxAllowed);
            return {
              ...item,
              quantity: clamped,
              totalPrice: clamped * item.product.price,
            };
          }
          return item;
        }),
      };
    }

    case "CLEAR":
      return { ...state, items: [] };

    default:
      return state;
  }
}

export const CartProvider: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const [state, dispatch] = useReducer(cartReducer, {
    items: [],
    isInitialized: false,
  });

  const { showToast } = useToast();
  const { user, isAuthenticated } = useAuth();
  const isFirstSyncRef = useRef(true);
  const lastSyncedUserIdRef = useRef<string | null>(null);
  const skipNextRemoteSyncRef = useRef(false);
  const latestItemsRef = useRef<CartItem[]>(state.items);
  latestItemsRef.current = state.items;

  // Load from localStorage on mount (SSR safe)
  useEffect(() => {
    try {
      const saved = localStorage.getItem(CART_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          // Validate structure against corrupted data
          const validItems = parsed
            .filter(
              (item) => item && item.productId && item.product && typeof item.quantity === "number"
            )
            .map((item) => ({
              ...item,
              product: {
                ...item.product,
                // Carts saved before Phase 8C stored plain image strings.
                images: normalizeImageAssets(item.product.images),
              },
            }));
          dispatch({ type: "INIT", payload: validItems });
          return;
        }
      }
    } catch {
      // Corrupted storage recovered safely
      try {
        localStorage.removeItem(CART_STORAGE_KEY);
      } catch {}
    }
    dispatch({ type: "INIT", payload: [] });
  }, []);

  // Persist to localStorage on state changes (guest carts only in Supabase mode)
  useEffect(() => {
    if (!state.isInitialized) return;
    if (isSupabaseMode() && isAuthenticated) return;
    if (isFirstSyncRef.current) {
      isFirstSyncRef.current = false;
      return;
    }
    try {
      localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(state.items));
    } catch {
      // Handle quota or private browsing issues
    }
  }, [state.items, state.isInitialized, isAuthenticated]);

  // Supabase mode: merge the guest cart into the database on login.
  useEffect(() => {
    if (!isSupabaseMode() || !state.isInitialized) return;

    if (!isAuthenticated || !user) {
      if (lastSyncedUserIdRef.current) {
        lastSyncedUserIdRef.current = null;
        dispatch({ type: "INIT", payload: [] });
        try {
          localStorage.removeItem(CART_STORAGE_KEY);
        } catch {
          // ignore storage errors
        }
      }
      return;
    }

    if (lastSyncedUserIdRef.current === user.id) return;
    lastSyncedUserIdRef.current = user.id;
    let cancelled = false;

    const mergeCart = async () => {
      try {
        const dbCartRepository = await getDbCartRepository();
        const guestLines = latestItemsRef.current.map((item) => ({
          productId: item.productId,
          quantity: item.quantity,
        }));
        const remoteLines = await dbCartRepository.list();

        // Higher quantity wins; live stock/10 caps each line (buildCartItem).
        const quantities = maxCartQuantities(remoteLines, guestLines);
        const ids = [...quantities.keys()];

        const products =
          ids.length > 0 ? await productRepository.getProductsByIds(ids) : [];
        const merged = products
          .filter((product): product is Product =>
            Boolean(product && product.stock > 0)
          )
          .map((product) =>
            buildCartItem(product, quantities.get(product.id) || 1)
          );

        if (cancelled) return;
        skipNextRemoteSyncRef.current = true;
        dispatch({ type: "INIT", payload: merged });
        await dbCartRepository.replace(
          merged.map((item) => ({
            productId: item.productId,
            quantity: item.quantity,
          }))
        );
        // Guest copy is now safely merged into the database.
        try {
          localStorage.removeItem(CART_STORAGE_KEY);
        } catch {
          // ignore storage errors
        }
      } catch (error) {
        lastSyncedUserIdRef.current = null;
        if (!cancelled) {
          console.error("[CartContext] Failed to merge cart:", error);
          showToast({
            type: "warning",
            title: "Cart sync failed",
            description: "We could not merge your saved bag. Please try again.",
          });
        }
      }
    };

    void mergeCart();
    return () => {
      cancelled = true;
      lastSyncedUserIdRef.current = null;
    };
  }, [state.isInitialized, isAuthenticated, user, showToast]);

  // Supabase mode: optimistic local state, debounced DB persistence.
  useEffect(() => {
    if (!isSupabaseMode() || !state.isInitialized) return;
    if (!isAuthenticated || !user) return;
    if (lastSyncedUserIdRef.current !== user.id) return;
    if (skipNextRemoteSyncRef.current) {
      skipNextRemoteSyncRef.current = false;
      return;
    }

    const timer = window.setTimeout(async () => {
      const dbCartRepository = await getDbCartRepository().catch(() => null);
      try {
        if (!dbCartRepository) return;
        await dbCartRepository.replace(
          state.items.map((item) => ({
            productId: item.productId,
            quantity: item.quantity,
          }))
        );
      } catch (error) {
        console.error("[CartContext] Failed to persist cart:", error);
        if (!dbCartRepository) return;
        try {
          const remote = await dbCartRepository.list();
          const quantities = new Map(
            remote.map((line) => [line.productId, line.quantity])
          );
          const products =
            remote.length > 0
              ? await productRepository.getProductsByIds(
                  remote.map((line) => line.productId)
                )
              : [];
          dispatch({
            type: "INIT",
            payload: products
              .filter((product): product is Product => Boolean(product))
              .map((product) =>
                buildCartItem(product, quantities.get(product.id) || 1)
              ),
          });
        } catch {
          // Leave the optimistic state; checkout revalidates everything.
        }
      }
    }, 700);

    return () => window.clearTimeout(timer);
  }, [state.items, state.isInitialized, isAuthenticated, user]);

  // Signed-out shoppers keep a live localStorage cart; refresh snapshots once
  // against the catalog so prices and stock are not stale.
  const hasRevalidatedGuestRef = useRef(false);
  useEffect(() => {
    if (!isSupabaseMode() || !state.isInitialized) return;
    if (isAuthenticated || hasRevalidatedGuestRef.current) return;
    if (state.items.length === 0) return;
    hasRevalidatedGuestRef.current = true;

    const revalidate = async () => {
      const products = await productRepository.getProductsByIds(
        state.items.map((item) => item.productId)
      );
      const productMap = new Map(products.map((p) => [p.id, p]));
      const refreshed = state.items
        .map((item) => {
          const product = productMap.get(item.productId);
          return product && product.stock > 0
            ? buildCartItem(product, item.quantity)
            : null;
        })
        .filter((item): item is CartItem => Boolean(item));
      dispatch({
        type: "INIT",
        payload: refreshed,
      });
    };

    void revalidate();
  }, [state.isInitialized, state.items, isAuthenticated]);

  // Pure financial summary (driven by admin-managed store settings)
  const settings = useStoreSettings();
  const summary = useMemo(() => {
    return calculateCartSummary(state.items, {
      freeDeliveryThreshold: settings.freeDeliveryThreshold,
      flatDeliveryFee: settings.flatDeliveryFee,
      platformFee: settings.platformFee,
    });
  }, [state.items, settings.freeDeliveryThreshold, settings.flatDeliveryFee, settings.platformFee]);

  const addItem = useCallback(
    (product: Product, quantity = 1) => {
      dispatch({ type: "ADD_ITEM", payload: { product, quantity } });
      showToast({
        type: "success",
        title: "Added to Bag",
        description: `${product.title} has been added to your shopping cart.`,
        duration: 3000,
      });
    },
    [showToast]
  );

  const removeItem = useCallback(
    (productId: string) => {
      const item = state.items.find((i) => i.productId === productId);
      dispatch({ type: "REMOVE_ITEM", payload: { productId } });
      showToast({
        type: "info",
        title: "Item Removed",
        description: item ? `${item.product.title} removed from bag.` : "Item removed from bag.",
        duration: 2000,
      });
    },
    [state.items, showToast]
  );

  const updateQuantity = useCallback(
    (productId: string, quantity: number) => {
      const item = state.items.find((i) => i.productId === productId);
      const maxAllowed = item ? Math.min(item.product.stock || 10, 10) : 10;

      if (quantity > maxAllowed) {
        showToast({
          type: "warning",
          title: "Maximum Limit Reached",
          description: `Only ${maxAllowed} units available in stock.`,
          duration: 2500,
        });
      }

      dispatch({ type: "UPDATE_QTY", payload: { productId, quantity } });
    },
    [state.items, showToast]
  );

  const clearCart = useCallback(() => {
    dispatch({ type: "CLEAR" });
  }, []);

  const getItemQuantity = useCallback(
    (productId: string): number => {
      const item = state.items.find((i) => i.productId === productId);
      return item ? item.quantity : 0;
    },
    [state.items]
  );

  const contextValue = useMemo<CartContextType>(() => {
    return {
      items: state.items,
      isInitialized: state.isInitialized,
      ...summary,
      addItem,
      removeItem,
      updateQuantity,
      clearCart,
      getItemQuantity,
    };
  }, [
    state.items,
    state.isInitialized,
    summary,
    addItem,
    removeItem,
    updateQuantity,
    clearCart,
    getItemQuantity,
  ]);

  return <CartContext.Provider value={contextValue}>{children}</CartContext.Provider>;
};

export function useCart() {
  const context = useContext(CartContext);
  if (!context) {
    throw new Error("useCart must be used within a CartProvider");
  }
  return context;
}

