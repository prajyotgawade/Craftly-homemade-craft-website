"use client";

import { useEffect, useState } from "react";
import type { AdminSettings } from "@/types/admin";
import {
  DEFAULT_ADMIN_SETTINGS,
  getSettingsSync,
  settingsRepository,
} from "@/lib/repositories/settingsRepository";
import { isSupabaseMode } from "@/lib/config/dataMode";

/**
 * Storefront hook for admin-managed settings.
 *
 * Starts from the launch defaults so server and first client render match.
 * Mock mode swaps in localStorage immediately; Supabase mode fetches the
 * single `store_settings` row asynchronously.
 */
export function useStoreSettings(): AdminSettings {
  const [settings, setSettings] = useState<AdminSettings>(DEFAULT_ADMIN_SETTINGS);

  useEffect(() => {
    let cancelled = false;
    let unsubscribe: (() => void) | undefined;
    let loadTimer: number | undefined;

    const attach = () => {
      unsubscribe = settingsRepository.subscribe((next) => {
        if (!cancelled) setSettings(next);
      });

      settingsRepository
        .get()
        .then((next) => {
          if (!cancelled) setSettings(next);
        })
        .catch((error) => {
          console.error("[useStoreSettings] Failed to load settings:", error);
        });
    };

    if (!isSupabaseMode()) {
      // Mock mode is localStorage-backed: instant and safe to attach now.
      setSettings(getSettingsSync());
      attach();
    } else {
      // Supabase mode: the fetch — and the library behind it — waits until
      // the first view has settled. The server already rendered the launch
      // defaults, so nothing visible is missing in the meantime.
      loadTimer = window.setTimeout(attach, 3000);
    }

    return () => {
      cancelled = true;
      if (loadTimer !== undefined) window.clearTimeout(loadTimer);
      unsubscribe?.();
    };
  }, []);

  return settings;
}
