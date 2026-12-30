import { NextResponse, type NextRequest } from "next/server";
import { updateSession } from "@/lib/supabase/middleware";
import { buildCspHeader } from "@/lib/security/csp";

/**
 * Phase 8F request pipeline: session refresh + route gates (existing), plus
 *   * the app's documented third-party CSP allowance (production) — see
 *     src/lib/security/csp.ts for why it is nonce-less,
 *   * a request id echoed on the response and read by structured logs,
 *   * `x-robots-tag: noindex` on every private surface,
 *   * one structured access-log line per API/page request (pathname only —
 *     query strings can carry tokens, so they are never logged).
 */

const PRIVATE_PREFIXES = [
  "/admin",
  "/account",
  "/checkout",
  "/cart",
  "/orders",
  "/notifications",
  "/login",
  "/search",
  "/wishlist",
  "/payment-failed",
  "/order-success",
  "/design-system",
  "/offline",
  "/auth",
];

function isPrivatePath(pathname: string): boolean {
  return PRIVATE_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`)
  );
}

export async function middleware(request: NextRequest) {
  const requestId = crypto.randomUUID();
  const nodeEnv = process.env.NODE_ENV;
  const host = (request.headers.get("host") ?? "").toLowerCase();
  const isLocalHost =
    host.startsWith("localhost") ||
    host.startsWith("127.0.0.1") ||
    host.startsWith("[::1]");
  const csp = buildCspHeader({ nodeEnv, isLocalhost: isLocalHost });

  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("x-request-id", requestId);

  const startedAt = Date.now();
  const response = await updateSession(request, { requestHeaders });

  response.headers.set("content-security-policy", csp);
  response.headers.set("x-request-id", requestId);
  if (isPrivatePath(request.nextUrl.pathname)) {
    response.headers.set("x-robots-tag", "noindex, nofollow");
  }

  // HSTS for real hosts only. Browsers apply HSTS to `localhost` over plain
  // HTTP too, which would upgrade every later http://localhost redirect to
  // https://localhost and fail with SSL errors (RSC prefetches included).
  if (nodeEnv === "production" && !isLocalHost) {
    response.headers.set(
      "strict-transport-security",
      "max-age=63072000; includeSubDomains; preload"
    );
  }

  const pathname = request.nextUrl.pathname;
  const isApi = pathname.startsWith("/api/");
  if (nodeEnv === "production" || isApi) {
    try {
      console.log(
        JSON.stringify({
          ts: new Date().toISOString(),
          level: "info",
          event: "request",
          method: request.method,
          path: pathname,
          status: response.status,
          reqId: requestId,
          ms: Date.now() - startedAt,
        })
      );
    } catch {
      // Logging must never break a request.
    }
  }

  return response;
}

export const config = {
  matcher: [
    /*
     * Run on everything except Next.js internals and static assets. The
     * handler is a fast no-op in mock mode.
     */
    "/((?!_next/static|_next/image|favicon.ico|icons/|images/|manifest.json|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|txt|xml)$).*)",
  ],
};
