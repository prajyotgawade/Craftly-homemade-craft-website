/**
 * Core logic for GET /api/imagekit/auth (pure, dependency-injected so the
 * route handler stays thin and the rules are unit-testable).
 *
 * The route proves who the caller is against the database, verifies their
 * role is admin or seller, rate-limits them, and only then asks the server
 * SDK to sign short-lived upload credentials. The private key never leaves
 * the server.
 */
import { resolveUploadFolder, type ImageKitRole } from "./folders";

/** Thrown by the rate-limit dependency when the caller is throttled. */
export class RateLimitedError extends Error {
  constructor() {
    super("RATE_LIMITED");
    this.name = "RateLimitedError";
  }
}

export interface ImageKitAuthCaller {
  role: ImageKitRole;
  sellerId: string | null;
}

export interface ImageKitAuthParams {
  token: string;
  expire: number;
  signature: string;
}

export interface ImageKitAuthDeps {
  /** Resolves the signed-in user from the session; null when anonymous. */
  authenticate(): Promise<ImageKitAuthCaller | null>;
  /** Enforces the per-user SQL rate limit; throws RateLimitedError when hit. */
  enforceRateLimit(): Promise<void>;
  /** Signs short-lived upload credentials with the server-held private key. */
  signAuthParams(expiresInSeconds: number): ImageKitAuthParams;
}

export interface ImageKitAuthResult {
  status: number;
  body: Record<string, unknown>;
}

/** Upload credentials stay short-lived: valid for 10 minutes. */
export const UPLOAD_AUTH_TTL_SECONDS = 600;

/**
 * Handles an upload-credential request.
 * 401 anonymous · 403 customer/invalid folder · 429 throttled · 200 credentials.
 */
export async function handleImageKitAuth(
  requestedFolder: string | null,
  deps: ImageKitAuthDeps
): Promise<ImageKitAuthResult> {
  const caller = await deps.authenticate();
  if (!caller) {
    return { status: 401, body: { error: "auth_required" } };
  }

  const folder = resolveUploadFolder({
    role: caller.role,
    sellerId: caller.sellerId,
    requested: requestedFolder,
  });
  if (!folder.ok) {
    return { status: folder.status, body: { error: "forbidden" } };
  }

  try {
    await deps.enforceRateLimit();
  } catch (error) {
    if (error instanceof RateLimitedError) {
      return {
        status: 429,
        body: {
          error: "rate_limited",
          message: "Too many attempts. Please wait a few minutes and try again.",
        },
      };
    }
    throw error;
  }

  const params = deps.signAuthParams(UPLOAD_AUTH_TTL_SECONDS);
  return {
    status: 200,
    body: { ...params, folder: folder.folder },
  };
}
