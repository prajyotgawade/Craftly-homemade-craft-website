/**
 * GET /api/imagekit/auth
 *
 * Issues short-lived ImageKit upload credentials to signed-in admins and
 * sellers only. The caller's role and seller link are read from the database
 * (never from the client), the request is rate-limited per user through the
 * `imagekit_auth_guard` RPC, and the private key never leaves this server.
 */
import { NextResponse } from "next/server";
import { getServerAuthContext } from "@/lib/supabase/server";
// Activate the process-wide error reporter (server-only) for this entry.
import "@/lib/monitoring";
import { logServerError } from "@/lib/supabase/serverLogger";
import {
  handleImageKitAuth,
  RateLimitedError,
  type ImageKitAuthDeps,
} from "@/lib/imagekit/auth";
import { imagekitConfigured, signUploadAuthParams } from "@/lib/imagekit/server";

export const dynamic = "force-dynamic";

export async function GET(request: Request): Promise<NextResponse> {
  const context = await getServerAuthContext();
  const requestedFolder = new URL(request.url).searchParams.get("folder");

  if (context && !imagekitConfigured()) {
    return NextResponse.json(
      {
        error: "imagekit_not_configured",
        message: "Image uploads are not set up yet. Please contact support.",
      },
      { status: 503 }
    );
  }

  const deps: ImageKitAuthDeps = {
    authenticate: async () => {
      if (!context) return null;
      return {
        role: context.role,
        sellerId: context.seller?.id ?? null,
      };
    },
    enforceRateLimit: async () => {
      if (!context) return;
      const { error } = await context.supabase.rpc("imagekit_auth_guard");
      if (!error) return;
      if (error.message?.includes("RATE_LIMITED")) {
        throw new RateLimitedError();
      }
      // The signed-in caller already passed authentication; surface anything
      // else as a server error without echoing database internals.
      throw new Error(`rate_limit_check_failed: ${error.code ?? "unknown"}`);
    },
    signAuthParams: (expiresInSeconds) => signUploadAuthParams(expiresInSeconds),
  };

  try {
    const result = await handleImageKitAuth(requestedFolder, deps);
    return NextResponse.json(result.body, { status: result.status });
  } catch (error) {
    if (error instanceof RateLimitedError) {
      // Reached only if the limiter throws outside the typed path above.
      return NextResponse.json(
        {
          error: "rate_limited",
          message: "Too many attempts. Please wait a few minutes and try again.",
        },
        { status: 429 }
      );
    }
    logServerError("imagekit_auth_failed", {
      action: "imagekit_auth",
      role: context?.role,
      detail: error instanceof Error ? error.message : "unknown error",
    });
    return NextResponse.json(
      {
        error: "server_error",
        message: "Image uploads are unavailable right now. Please try again.",
      },
      { status: 500 }
    );
  }
}
