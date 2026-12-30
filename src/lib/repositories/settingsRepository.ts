import type { AdminSettings } from "@/types/admin";
import {
  STORAGE_KEYS,
  readObject,
  subscribeToDataUpdates,
  writeObject,
} from "./mockStore";
import {
  DEFAULT_ADMIN_SETTINGS,
  normalizeSettings,
} from "@/lib/settingsDefaults";
import { isSupabaseMode } from "@/lib/config/dataMode";

export { DEFAULT_ADMIN_SETTINGS } from "@/lib/settingsDefaults";

const delay = (ms = 120) => new Promise((resolve) => setTimeout(resolve, ms));

/** Synchronous read for cart/order math (localStorage on client, defaults on server). */
export function getSettingsSync(): AdminSettings {
  return normalizeSettings(
    readObject<Partial<AdminSettings>>(STORAGE_KEYS.settings, DEFAULT_ADMIN_SETTINGS)
  );
}

export interface SettingsRepository {
  get(): Promise<AdminSettings>;
  update(settings: AdminSettings): Promise<AdminSettings>;
  reset(): Promise<AdminSettings>;
  subscribe(callback: (settings: AdminSettings) => void): () => void;
}

class MockSettingsRepository implements SettingsRepository {
  async get(): Promise<AdminSettings> {
    await delay();
    return getSettingsSync();
  }

  async update(settings: AdminSettings): Promise<AdminSettings> {
    await delay(200);
    const normalized = normalizeSettings(settings);
    writeObject(STORAGE_KEYS.settings, normalized, "settings");
    return normalized;
  }

  async reset(): Promise<AdminSettings> {
    await delay(150);
    writeObject(STORAGE_KEYS.settings, DEFAULT_ADMIN_SETTINGS, "settings");
    return DEFAULT_ADMIN_SETTINGS;
  }

  subscribe(callback: (settings: AdminSettings) => void): () => void {
    return subscribeToDataUpdates((scope) => {
      if (!scope || scope === "settings") callback(getSettingsSync());
    });
  }
}

/**
 * Loads the Supabase settings repository on first use so supabase-js stays
 * out of the initial bundle. `subscribe()` is part of the synchronous
 * interface, so it attaches as soon as the implementation finishes loading
 * and hands back an unsubscribe that is safe to call in the meantime.
 */
class LazySupabaseSettingsRepository implements SettingsRepository {
  private impl: Promise<SettingsRepository> | null = null;

  private load(): Promise<SettingsRepository> {
    if (!this.impl) {
      this.impl = import("@/lib/supabase/settingsRepository").then(
        (m) => new m.SupabaseSettingsRepository()
      );
    }
    return this.impl;
  }

  async get(): Promise<AdminSettings> {
    return (await this.load()).get();
  }

  async update(settings: AdminSettings): Promise<AdminSettings> {
    return (await this.load()).update(settings);
  }

  async reset(): Promise<AdminSettings> {
    return (await this.load()).reset();
  }

  subscribe(callback: (settings: AdminSettings) => void): () => void {
    let detach: (() => void) | undefined;
    let disposed = false;
    void this.load()
      .then((impl) => {
        if (!disposed) detach = impl.subscribe(callback);
      })
      .catch((error) => {
        console.error("[settingsRepository] subscribe failed:", error);
      });
    return () => {
      disposed = true;
      detach?.();
      detach = undefined;
    };
  }
}

export const settingsRepository: SettingsRepository = isSupabaseMode()
  ? new LazySupabaseSettingsRepository()
  : new MockSettingsRepository();
