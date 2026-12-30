import { NextResponse, type NextRequest } from "next/server";
import { createServerClient } from "@supabase/ssr";
import type { Database } from "@/types/database";
import { isSupabaseMode } from "@/lib/config/dataMode";
import { getSupabaseEnv, isSupabaseConfigured } from "./env";

const PROTECTED_PREFIXES = [
  "/account",
  "/checkout",
  "/orders",
  "/notifications",
];

const ADMIN_PREFIX = "/admin";

function isProtectedPath(pathname: string): boolean {
  return PROTECTED_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`)
  );
}

function loginRedirect(request: NextRequest): NextResponse {
  const url = request.nextUrl.clone();
  const next = `${request.nextUrl.pathname}${request.nextUrl.search}`;
  url.pathname = "/login";
  url.search = `?next=${encodeURIComponent(next)}`;
  return NextResponse.redirect(url);
}

/**
 * Refreshes the Supabase session cookie and enforces server-side route gates.
 * In mock mode this is a no-op so the demo app keeps working unchanged.
 *
 * `options.requestHeaders` lets the outer middleware inject per-request
 * values (request id) that must reach the render pass.
 */
export async function updateSession(
  request: NextRequest,
  options?: { requestHeaders?: Headers }
): Promise<NextResponse> {
  const forwardedHeaders = options?.requestHeaders ?? request.headers;

  if (!isSupabaseMode()) {
    return NextResponse.next({ request: { headers: forwardedHeaders } });
  }

  // Fail closed with a clear developer error rather than pretending the app is
  // protected when credentials are missing.
  if (!isSupabaseConfigured()) {
    if (process.env.NODE_ENV !== "production") {
      console.error(
        "[middleware] NEXT_PUBLIC_DATA_MODE=supabase but Supabase env vars are missing."
      );
    }
    const pathname = request.nextUrl.pathname;
    if (isProtectedPath(pathname) || pathname.startsWith(ADMIN_PREFIX)) {
      return new NextResponse(
        "Supabase is not configured. Set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY.",
        { status: 500, headers: { "content-type": "text/plain; charset=utf-8" } }
      );
    }
    return NextResponse.next({ request: { headers: forwardedHeaders } });
  }

  let response = NextResponse.next({ request: { headers: forwardedHeaders } });
  const { pathname } = request.nextUrl;
  const hasSessionCookie = request.cookies
    .getAll()
    .some((cookie) => cookie.name.startsWith("sb-") && cookie.name.includes("auth-token"));

  // Fast path: anonymous visitors with no Supabase auth cookie can proceed on
  // public pages (or redirect cleanly on protected pages) without a network
  // roundtrip to Supabase Auth on every navigation and RSC prefetch.
  if (!hasSessionCookie) {
    if (isProtectedPath(pathname) || pathname.startsWith(ADMIN_PREFIX)) {
      return loginRedirect(request);
    }
    return response;
  }

  const { url, anonKey } = getSupabaseEnv();

  const supabase = createServerClient<Database>(url, anonKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet, headers) {
        cookiesToSet.forEach(({ name, value }) =>
          request.cookies.set(name, value)
        );
        response = NextResponse.next({ request: { headers: forwardedHeaders } });
        cookiesToSet.forEach(({ name, value, options }) =>
          response.cookies.set(name, value, options)
        );
        Object.entries(headers || {}).forEach(([key, value]) =>
          response.headers.set(key, value)
        );
      },
    },
  });

  // Touching getUser() refreshes expired tokens and writes updated cookies.
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user && (isProtectedPath(pathname) || pathname.startsWith(ADMIN_PREFIX))) {
    return loginRedirect(request);
  }

  if (user && pathname.startsWith(ADMIN_PREFIX)) {
    const { data: profile } = await supabase
      .from("profiles")
      .select("role")
      .eq("id", user.id)
      .maybeSingle();

    const role = profile?.role;
    if (role !== "admin" && role !== "seller") {
      const denied = request.nextUrl.clone();
      denied.pathname = "/account";
      denied.search = "?notice=admin-only";
      return NextResponse.redirect(denied);
    }
  }

  return response;
}
