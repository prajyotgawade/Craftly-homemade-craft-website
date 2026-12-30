import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getSiteUrl } from "@/lib/supabase/env";
import { sanitizeNextPath } from "@/lib/auth/redirect";
import { enforceRateLimit } from "@/lib/security/rateLimit";

export const dynamic = "force-dynamic";

/**
 * Handles the Google OAuth PKCE callback, writes the session cookies and
 * redirects to a validated same-origin path.
 *
 * Rate limited per IP (Phase 8F): the code exchange is login-adjacent, so
 * repeated hits (code replay attempts / probing) are throttled before the
 * exchange runs.
 */
export async function GET(request: Request): Promise<NextResponse> {
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const next = sanitizeNextPath(url.searchParams.get("next"), "/account");
  const siteUrl = getSiteUrl();

  if (code) {
    const forwarded = request.headers.get("x-forwarded-for");
    const ip = forwarded?.split(",")[0].trim() || request.headers.get("x-real-ip");

    const throttle = await enforceRateLimit({
      scope: "auth_callback",
      limit: 30,
      windowSec: 300,
      userId: ip,
    });
    if (!throttle.ok) {
      const blocked = new URL("/login", siteUrl);
      blocked.searchParams.set("error", "auth");
      return NextResponse.redirect(blocked);
    }

    const supabase = createSupabaseServerClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) {
      return NextResponse.redirect(new URL(next, siteUrl));
    }
    if (process.env.NODE_ENV !== "production") {
      console.error("[auth/callback] exchange failed:", error.message);
    }
  }

  const failure = new URL("/login", siteUrl);
  failure.searchParams.set("error", "auth");
  if (next !== "/account") failure.searchParams.set("next", next);
  return NextResponse.redirect(failure);
}
