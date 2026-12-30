/**
 * Shared localStorage-backed mock store.
 *
 * Storefront and admin repositories both read/write these keys, so admin edits
 * (products, categories, banners, reviews, settings) are visible to shoppers
 * immediately. Phase 8 replaces this module with Supabase queries.
 */

export const DATA_UPDATED_EVENT = "craftly:data-updated";

export const STORAGE_KEYS = {
  products: "craftly_products_v1",
  categories: "craftly_categories_v1",
  banners: "craftly_banners_v1",
  reviews: "craftly_reviews_v1",
  sellers: "craftly_sellers_v1",
  settings: "craftly_settings_v1",
  payouts: "craftly_payouts_v1",
  orders: "craftly_orders_v1",
} as const;

export type DataScope =
  | "products"
  | "categories"
  | "banners"
  | "reviews"
  | "sellers"
  | "settings"
  | "payouts"
  | "orders";

function clone<T>(value: T): T {
  if (typeof structuredClone === "function") return structuredClone(value);
  return JSON.parse(JSON.stringify(value)) as T;
}

function canUseStorage(): boolean {
  return typeof window !== "undefined" && typeof localStorage !== "undefined";
}

export function readCollection<T>(key: string, seed: readonly T[]): T[] {
  if (!canUseStorage()) return clone(seed as T[]);

  try {
    const raw = localStorage.getItem(key);
    if (!raw) {
      const initial = clone(seed as T[]);
      localStorage.setItem(key, JSON.stringify(initial));
      return initial;
    }
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as T[]) : clone(seed as T[]);
  } catch (error) {
    console.error(`[mockStore] Failed to read ${key}:`, error);
    return clone(seed as T[]);
  }
}

export function writeCollection<T>(key: string, items: T[], scope: DataScope): void {
  if (!canUseStorage()) return;
  try {
    localStorage.setItem(key, JSON.stringify(items));
    emitDataUpdate(scope);
  } catch (error) {
    console.error(`[mockStore] Failed to write ${key}:`, error);
    throw new Error("Mock storage is full. Remove some uploaded images and try again.");
  }
}

export function readObject<T>(key: string, seed: T): T {
  if (!canUseStorage()) return clone(seed);

  try {
    const raw = localStorage.getItem(key);
    if (!raw) {
      const initial = clone(seed);
      localStorage.setItem(key, JSON.stringify(initial));
      return initial;
    }
    return JSON.parse(raw) as T;
  } catch (error) {
    console.error(`[mockStore] Failed to read ${key}:`, error);
    return clone(seed);
  }
}

export function writeObject<T>(key: string, value: T, scope: DataScope): void {
  if (!canUseStorage()) return;
  try {
    localStorage.setItem(key, JSON.stringify(value));
    emitDataUpdate(scope);
  } catch (error) {
    console.error(`[mockStore] Failed to write ${key}:`, error);
    throw new Error("Mock storage is full. Remove some uploaded images and try again.");
  }
}

export function emitDataUpdate(scope: DataScope): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent(DATA_UPDATED_EVENT, { detail: { scope } }));
}

/**
 * Subscribe to same-tab admin writes and cross-tab storage updates.
 * Returns an unsubscribe function.
 */
export function subscribeToDataUpdates(
  callback: (scope?: DataScope) => void
): () => void {
  if (typeof window === "undefined") return () => {};

  const handleCustom = (event: Event) => {
    const detail = (event as CustomEvent<{ scope?: DataScope }>).detail;
    callback(detail?.scope);
  };

  const handleStorage = (event: StorageEvent) => {
    if (!event.key) return;
    const scope = (Object.keys(STORAGE_KEYS) as Array<keyof typeof STORAGE_KEYS>).find(
      (key) => STORAGE_KEYS[key] === event.key
    );
    callback(scope);
  };

  window.addEventListener(DATA_UPDATED_EVENT, handleCustom);
  window.addEventListener("storage", handleStorage);

  return () => {
    window.removeEventListener(DATA_UPDATED_EVENT, handleCustom);
    window.removeEventListener("storage", handleStorage);
  };
}

export function makeId(prefix: string): string {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
}

export function slugify(value: string): string {
  return value
    .toLowerCase()
    .trim()
    .replace(/['’]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
}
