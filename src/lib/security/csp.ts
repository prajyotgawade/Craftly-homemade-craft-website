/**
 * Content-Security-Policy builder (Phase 8F).
 *
 * Pure and edge-safe (imported by middleware): no env reads, no crypto.
 * Two policies are built from the same directive set:
 *
 *   * production — a host allowlist: `'self'` + the two payment SDK hosts.
 *     NOTE: a per-request nonce was tried first and deliberately removed.
 *     Next.js prerenders (SSG/ISR) pages to static HTML at build time, so
 *     the request-time nonce can never appear on those pages' <script> tags —
 *     nonce + strict-dynamic therefore blocked EVERY script (hydration dead
 *     on / and /product/*, Lighthouse best-practices failures). Middleware
 *     runs before rendering and cannot patch cached HTML, so a uniform
 *     nonce-less policy is the only correct option for a static-heavy app.
 *     Inline event handlers stay blocked via `script-src-attr 'none'`, and
 *     'unsafe-eval' is intentionally absent.
 *   * development — relaxed (`unsafe-inline` / `unsafe-eval`, HMR websocket)
 *     so the dev overlay and hot reload keep working.
 *
 * Third-party allowances (the "documented allowances" from the security
 * review):
 *   * checkout.razorpay.com / sdk.cashfree.com — payment SDK scripts,
 *   * *.razorpay.com / *.cashfree.com            — SDK network calls + iframes,
 *   * *.supabase.co (http + ws)                  — Supabase auth/database,
 *   * ik.imagekit.io / upload.imagekit.io        — images + direct uploads,
 *   * lh3.googleusercontent.com                 — Google sign-in avatars,
 *   * *.sentry.io / *.ingest.sentry.io           — optional error reporting,
 *   * accounts.google.com (frame)               — Google sign-in popup.
 *
 * Deliberately NOT allowed: any Shiprocket domain (tracking is server-side
 * only), arbitrary fonts CDNs (next/font self-hosts), and analytics — the
 * app ships none.
 */

export interface CspOptions {
  /** Defaults to process.env.NODE_ENV. */
  nodeEnv?: string;
  /**
   * True for loopback hosts. `upgrade-insecure-requests` is skipped there:
   * Chrome applies it when following redirects, so an RSC prefetch 307 to
   * `/login` gets rewritten to `https://localhost:3000/...` and fails with
   * ERR_SSL_PROTOCOL_ERROR (console errors + broken prefetches locally).
   */
  isLocalhost?: boolean;
}

const PAYMENT_SCRIPTS =
  "https://checkout.razorpay.com https://sdk.cashfree.com";

const IMAGE_SOURCES =
  "'self' data: blob: https://ik.imagekit.io https://*.supabase.co https://lh3.googleusercontent.com";

const CONNECT_SOURCES =
  "'self' https://*.supabase.co wss://*.supabase.co https://ik.imagekit.io " +
  "https://upload.imagekit.io https://api.imagekit.io https://*.razorpay.com " +
  "https://*.cashfree.com https://*.sentry.io https://*.ingest.sentry.io";

const FRAME_SOURCES =
  "'self' https://*.razorpay.com https://*.cashfree.com https://*.supabase.co " +
  "https://accounts.google.com";

/** Builds the CSP header value for one request. */
export function buildCspHeader(options: CspOptions = {}): string {
  const nodeEnv = options.nodeEnv ?? process.env.NODE_ENV;
  const isProduction = nodeEnv === "production";

  const scriptSrc = isProduction
    ? // Same-origin scripts + Next.js's own inline bootstrap/flight scripts
      // (prerendered HTML cannot carry a nonce — see file header) + the two
      // payment SDK hosts. 'unsafe-eval' is intentionally absent.
      ["'self'", "'unsafe-inline'", PAYMENT_SCRIPTS].join(" ")
    : // Dev needs eval (source maps / overlay) and the HMR websocket.
      [
        "'self'",
        "'unsafe-inline'",
        "'unsafe-eval'",
        PAYMENT_SCRIPTS,
        "ws://localhost:3000",
        "wss://localhost:3000",
      ].join(" ");

  const connectSrc = isProduction
    ? CONNECT_SOURCES
    : `${CONNECT_SOURCES} ws://localhost:3000 wss://localhost:3000`;

  const directives = [
    "default-src 'self'",
    "base-uri 'self'",
    "object-src 'none'",
    "script-src " + scriptSrc,
    "style-src 'self' 'unsafe-inline'",
    "img-src " + IMAGE_SOURCES,
    "font-src 'self' data:",
    "connect-src " + connectSrc,
    "frame-src " + FRAME_SOURCES,
    "frame-ancestors 'none'",
    "form-action 'self'",
    "manifest-src 'self'",
    "worker-src 'self' blob:",
  ];

  if (isProduction) {
    // React attaches all listeners from JS, so no inline handlers are needed:
    // this blocks classic `onerror=` XSS payloads even though 'unsafe-inline'
    // remains for Next.js's inline bootstrap scripts.
    directives.push("script-src-attr 'none'");
    if (!options.isLocalhost) {
      directives.push("upgrade-insecure-requests");
    }
  }

  return directives.join("; ");
}
