/**
 * Server-only payment configuration (Phase 8D).
 *
 * Every secret lives here and nowhere else: this module is marked
 * `server-only`, so any accidental import from a client component fails the
 * build. Only `NEXT_PUBLIC_RAZORPAY_KEY_ID` and `NEXT_PUBLIC_CASHFREE_ENV`
 * are safe to expose, and they are only ever returned to the browser through
 * server actions that have already decided the gateway is configured.
 */

import "server-only";
import { isSupabaseMode } from "@/lib/config/dataMode";
import type { PaymentAvailability } from "./types";

export interface RazorpayConfig {
  keyId: string;
  keySecret: string;
  webhookSecret: string;
}

export type CashfreeEnvironment = "sandbox" | "production";

export interface CashfreeConfig {
  clientId: string;
  clientSecret: string;
  /** Cashfree signs webhooks with the client secret (override optional). */
  webhookSecret: string;
  environment: CashfreeEnvironment;
  apiBase: string;
}

function read(name: string): string | null {
  const value = process.env[name]?.trim();
  return value && value.length > 0 ? value : null;
}

/** Checkout + API credentials, or null when Razorpay is not configured. */
export function getRazorpayConfig(): RazorpayConfig | null {
  const keyId = read("NEXT_PUBLIC_RAZORPAY_KEY_ID");
  const keySecret = read("RAZORPAY_KEY_SECRET");
  if (!keyId || !keySecret) return null;
  return {
    keyId,
    keySecret,
    webhookSecret: read("RAZORPAY_WEBHOOK_SECRET") ?? "",
  };
}

export function getCashfreeConfig(): CashfreeConfig | null {
  const clientId = read("CASHFREE_CLIENT_ID");
  const clientSecret = read("CASHFREE_CLIENT_SECRET");
  if (!clientId || !clientSecret) return null;

  const rawEnvironment = read("NEXT_PUBLIC_CASHFREE_ENV");
  const environment: CashfreeEnvironment =
    rawEnvironment === "production" ? "production" : "sandbox";

  return {
    clientId,
    clientSecret,
    webhookSecret: read("CASHFREE_WEBHOOK_SECRET") ?? clientSecret,
    environment,
    apiBase:
      environment === "production"
        ? "https://api.cashfree.com/pg"
        : "https://sandbox.cashfree.com/pg",
  };
}

/**
 * What checkout is allowed to offer. In mock mode both gateways are always
 * available (the simulation sheet needs no keys); in supabase mode a gateway
 * is offered only when its server-side keys exist, so customers never see an
 * option that would fail.
 */
export function getPaymentAvailability(): PaymentAvailability {
  if (!isSupabaseMode()) {
    return {
      mode: "mock",
      razorpay: true,
      cashfree: true,
      razorpayKeyId: null,
      cashfreeEnvironment: null,
    };
  }

  const razorpay = getRazorpayConfig();
  const cashfree = getCashfreeConfig();

  return {
    mode: "supabase",
    razorpay: Boolean(razorpay),
    cashfree: Boolean(cashfree),
    razorpayKeyId: razorpay?.keyId ?? null,
    cashfreeEnvironment: cashfree?.environment ?? null,
  };
}

/** Shared secret for the Vercel Cron protected expiry route. */
export function getCronSecret(): string | null {
  return read("CRON_SECRET");
}

/** Supabase service-role key, used by webhooks and cron (server only). */
export function getServiceRoleKey(): string | null {
  return read("SUPABASE_SERVICE_ROLE_KEY");
}
