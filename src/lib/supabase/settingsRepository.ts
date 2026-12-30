import type { AdminSettings } from "@/types/admin";
import { DEFAULT_ADMIN_SETTINGS } from "@/lib/settingsDefaults";
import type { SettingsRepository } from "@/lib/repositories/settingsRepository";
import { getSupabasePublicClient } from "./publicClient";
import { toFriendlySupabaseError } from "./errors";
import { mapSettingsRow } from "./catalogMappers";

const SETTINGS_CACHE_TTL_MS = 60_000;
let cachedSettings: AdminSettings | null = null;
let cachedAt = 0;
let inflightGet: Promise<AdminSettings> | null = null;
const settingsListeners = new Set<(settings: AdminSettings) => void>();

function notifyListeners(settings: AdminSettings): void {
  settingsListeners.forEach((listener) => {
    try {
      listener(settings);
    } catch {
      // Ignore subscriber errors.
    }
  });
}

/**
 * Storefront settings read from Supabase. Writes are admin-only server actions
 * that re-verify the caller's DB role before touching the row.
 *
 * Reads share a short client-side cache + inflight deduplication so header,
 * announcement bar, cart, and delivery components don't issue duplicate queries
 * on every page navigation.
 */
export class SupabaseSettingsRepository implements SettingsRepository {
  private readonly injectedClient?: ReturnType<typeof getSupabasePublicClient>;

  constructor(client?: ReturnType<typeof getSupabasePublicClient>) {
    this.injectedClient = client;
  }

  private get client() {
    return this.injectedClient ?? getSupabasePublicClient();
  }

  async get(): Promise<AdminSettings> {
    if (this.injectedClient) {
      const { data, error } = await this.client
        .from("store_settings")
        .select("*")
        .eq("id", 1)
        .maybeSingle();

      if (error) throw toFriendlySupabaseError(error);
      return data ? mapSettingsRow(data) : DEFAULT_ADMIN_SETTINGS;
    }

    const now = Date.now();
    if (cachedSettings && now - cachedAt < SETTINGS_CACHE_TTL_MS) {
      return cachedSettings;
    }
    if (inflightGet) {
      return inflightGet;
    }

    inflightGet = (async () => {
      try {
        const { data, error } = await this.client
          .from("store_settings")
          .select("*")
          .eq("id", 1)
          .maybeSingle();

        if (error) throw toFriendlySupabaseError(error);
        const resolved = data ? mapSettingsRow(data) : DEFAULT_ADMIN_SETTINGS;
        cachedSettings = resolved;
        cachedAt = Date.now();
        return resolved;
      } finally {
        inflightGet = null;
      }
    })();

    return inflightGet;
  }

  async update(settings: AdminSettings): Promise<AdminSettings> {
    const { saveStoreSettingsAction } = await import(
      "@/lib/actions/catalogActions"
    );
    const saved = await saveStoreSettingsAction(settings);
    cachedSettings = saved;
    cachedAt = Date.now();
    notifyListeners(saved);
    return saved;
  }

  async reset(): Promise<AdminSettings> {
    return this.update(DEFAULT_ADMIN_SETTINGS);
  }

  subscribe(callback: (settings: AdminSettings) => void): () => void {
    settingsListeners.add(callback);
    return () => {
      settingsListeners.delete(callback);
    };
  }
}
