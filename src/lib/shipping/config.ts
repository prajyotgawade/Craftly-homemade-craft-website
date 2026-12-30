/**
 * Server-only shipping configuration (Phase 8E).
 *
 * Shiprocket credentials never leave this module: it is marked
 * `server-only`, so any accidental import from a client component fails the
 * build. Nothing here is ever logged or returned to the browser — server
 * actions only ever expose the *mode* ("live" / "mock" / "disabled").
 *
 * Env vars (all server-side, none NEXT_PUBLIC_):
 *   SHIPROCKET_EMAIL          API user email
 *   SHIPROCKET_PASSWORD       API user password
 *   SHIPROCKET_WEBHOOK_TOKEN  shared token checked on inbound webhooks
 *   SHIPROCKET_PICKUP_LOCATION  default pickup nickname (fallback "Primary")
 *   SHIPROCKET_COURIER_PRIORITY recommended | cheapest | fastest
 *   SHIPROCKET_PICKUP_PINCODE default pickup pincode (fallback from settings)
 */

import "server-only";
import { isSupabaseMode } from "@/lib/config/dataMode";
import type { CourierPriority } from "./types";

export type ShippingMode =
  /** Live Shiprocket account configured — real bookings. */
  | "live"
  /** Mock data mode — full demo flow, no external calls. */
  | "mock"
  /** Supabase mode without credentials — feature gracefully hidden. */
  | "disabled";

export interface ShiprocketConfig {
  email: string;
  password: string;
  apiBase: string;
  pickupLocation: string;
  pickupPincode: string;
  courierPriority: CourierPriority;
}

function read(name: string): string | null {
  const value = process.env[name]?.trim();
  return value && value.length > 0 ? value : null;
}

/** Credentials + behaviour, or null when Shiprocket is not configured. */
export function getShiprocketConfig(): ShiprocketConfig | null {
  const email = read("SHIPROCKET_EMAIL");
  const password = read("SHIPROCKET_PASSWORD");
  if (!email || !password) return null;

  const priority = read("SHIPROCKET_COURIER_PRIORITY");
  const courierPriority: CourierPriority =
    priority === "cheapest" || priority === "fastest" ? priority : "recommended";

  return {
    email,
    password,
    apiBase:
      read("SHIPROCKET_API_BASE") ?? "https://apiv2.shiprocket.in/v1/external",
    pickupLocation: read("SHIPROCKET_PICKUP_LOCATION") ?? "Primary",
    pickupPincode: read("SHIPROCKET_PICKUP_PINCODE") ?? "110001",
    courierPriority,
  };
}

/** Shared secret Shiprocket sends in the webhook `x-api-key` header. */
export function getWebhookToken(): string | null {
  return read("SHIPROCKET_WEBHOOK_TOKEN");
}

/**
 * Which service the app is using right now.
 *   mock data mode            → "mock"
 *   supabase + credentials    → "live"
 *   supabase without creds    → "disabled" (UI hides the Shiprocket panel)
 */
export function getShippingMode(): ShippingMode {
  if (!isSupabaseMode()) return "mock";
  return getShiprocketConfig() ? "live" : "disabled";
}

/** True when a live Shiprocket account is configured. */
export function isShiprocketConfigured(): boolean {
  return getShippingMode() === "live";
}
