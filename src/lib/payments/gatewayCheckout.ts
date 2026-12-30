"use client";

/**
 * Browser-side loaders for the official gateway SDKs and the small piece of
 * state that survives the Cashfree redirect back to checkout.
 *
 * This module is client-only and touches no secrets: Razorpay gets the
 * public key id, Cashfree gets a payment session id minted by the server.
 * Success is never declared here — only the server confirms a payment.
 */

const RAZORPAY_CHECKOUT_SRC = "https://checkout.razorpay.com/v1/checkout.js";
const CASHFREE_SDK_SRC = "https://sdk.cashfree.com/js/v3/cashfree.js";

/** How long checkout keeps asking the server "did it go through?". */
export const CONFIRM_TIMEOUT_MS = 60_000;
const CONFIRM_POLL_MS = 2_500;

declare global {
  interface Window {
    Razorpay?: new (options: Record<string, unknown>) => RazorpayInstance;
    Cashfree?: {
      load?: (options: { mode: "sandbox" | "production" }) => Promise<CashfreeInstance>;
    } & Partial<CashfreeInstance>;
  }
}

interface RazorpayInstance {
  open(): void;
  on?: (event: string, handler: () => void) => void;
}

interface CashfreeInstance {
  checkout: (options: {
    paymentSessionId: string;
    redirectTarget?: "_self" | "_modal" | "_same";
    returnUrl?: string;
  }) => Promise<{ redirect?: boolean; error?: { message?: string } }>;
}

function injectScript(src: string): Promise<void> {
  return new Promise((resolve, reject) => {
    if (typeof document === "undefined") {
      reject(new Error("NOT_IN_BROWSER"));
      return;
    }
    const existing = document.querySelector<HTMLScriptElement>(
      `script[src="${src}"]`
    );
    if (existing) {
      if (existing.dataset.loaded === "true") {
        resolve();
        return;
      }
      existing.addEventListener("load", () => resolve(), { once: true });
      existing.addEventListener(
        "error",
        () => reject(new Error("SDK_LOAD_FAILED")),
        { once: true }
      );
      return;
    }

    const script = document.createElement("script");
    script.src = src;
    script.async = true;
    script.onload = () => {
      script.dataset.loaded = "true";
      resolve();
    };
    script.onerror = () => reject(new Error("SDK_LOAD_FAILED"));
    document.body.appendChild(script);
  });
}

export async function loadRazorpayCheckout(): Promise<void> {
  await injectScript(RAZORPAY_CHECKOUT_SRC);
  if (typeof window.Razorpay !== "function") {
    throw new Error("SDK_LOAD_FAILED");
  }
}

export async function loadCashfreeSdk(
  mode: "sandbox" | "production" =
    process.env.NEXT_PUBLIC_CASHFREE_ENV === "production"
      ? "production"
      : "sandbox"
): Promise<CashfreeInstance> {
  await injectScript(CASHFREE_SDK_SRC);
  const sdk = window.Cashfree;
  if (!sdk) throw new Error("SDK_LOAD_FAILED");

  if (typeof sdk.load === "function") {
    return sdk.load({ mode });
  }
  if (typeof sdk.checkout === "function") {
    return sdk as CashfreeInstance;
  }
  throw new Error("SDK_LOAD_FAILED");
}

export interface RazorpayCheckoutResult {
  providerOrderId: string;
  providerPaymentId: string;
  signature: string;
}

/**
 * Opens Razorpay Checkout for a server-created order.
 * Resolves with the handler payload, or `{ dismissed: true }` when the
 * customer closes the modal without paying (no success is implied).
 */
export function openRazorpayCheckout(input: {
  keyId: string;
  amountPaise: number;
  orderNumber: string;
  providerOrderId: string;
}): Promise<RazorpayCheckoutResult | { dismissed: true }> {
  return new Promise((resolve, reject) => {
    const RazorpayCtor = window.Razorpay;
    if (typeof RazorpayCtor !== "function") {
      reject(new Error("SDK_LOAD_FAILED"));
      return;
    }

    let settled = false;
    const instance = new RazorpayCtor({
      key: input.keyId,
      amount: input.amountPaise,
      currency: "INR",
      name: "Craftly",
      description: `Order ${input.orderNumber}`,
      order_id: input.providerOrderId,
      prefill: {},
      notes: {},
      theme: { color: "#0f766e" },
      handler: (response: Record<string, string>) => {
        settled = true;
        resolve({
          providerOrderId: response.razorpay_order_id ?? input.providerOrderId,
          providerPaymentId: response.razorpay_payment_id ?? "",
          signature: response.razorpay_signature ?? "",
        });
      },
      modal: {
        ondismiss: () => {
          if (!settled) resolve({ dismissed: true });
        },
      },
    });

    try {
      instance.open();
    } catch (error) {
      reject(error instanceof Error ? error : new Error("SDK_OPEN_FAILED"));
    }
  });
}

/**
 * Starts a Cashfree session. The official SDK redirects (there is no success
 * callback), so the caller persists a confirmation session first and resumes
 * polling when the customer lands back on checkout.
 */
export async function openCashfreeCheckout(input: {
  paymentSessionId: string;
  returnUrl: string;
  mode?: "sandbox" | "production";
}): Promise<void> {
  const cashfree = await loadCashfreeSdk(input.mode);
  const result = await cashfree.checkout({
    paymentSessionId: input.paymentSessionId,
    redirectTarget: "_self",
    returnUrl: input.returnUrl,
  });
  if (result?.error?.message) {
    throw new Error(result.error.message);
  }
}

/* ------------------------------------------------------------------ */
/* Confirmation session (survives the redirect back to checkout)       */
/* ------------------------------------------------------------------ */

const CONFIRM_KEY = "craftly_payment_confirm_v1";

export interface ConfirmingSession {
  orderId: string;
  provider: "razorpay" | "cashfree";
  startedAt: number;
}

export function saveConfirmingSession(
  session: ConfirmingSession
): void {
  try {
    sessionStorage.setItem(CONFIRM_KEY, JSON.stringify(session));
  } catch {
    // storage disabled: polling simply starts fresh on the next screen
  }
}

export function loadConfirmingSession(): ConfirmingSession | null {
  try {
    const raw = sessionStorage.getItem(CONFIRM_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as ConfirmingSession;
    if (!parsed?.orderId || !parsed.provider || typeof parsed.startedAt !== "number") {
      return null;
    }
    if (Date.now() - parsed.startedAt > CONFIRM_TIMEOUT_MS) {
      sessionStorage.removeItem(CONFIRM_KEY);
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function clearConfirmingSession(): void {
  try {
    sessionStorage.removeItem(CONFIRM_KEY);
  } catch {
    // ignore
  }
}

export { CONFIRM_POLL_MS };
