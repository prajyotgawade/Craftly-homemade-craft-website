/**
 * Timing-safe secret comparison (Phase 8F).
 *
 * Cron routes and webhook handlers compare shared secrets on every request.
 * A plain `===` short-circuits on the first differing byte, which lets an
 * attacker probe the secret byte by byte. Both sides are hashed first so the
 * comparison always runs over equal-length buffers, then compared in constant
 * time via node:crypto.
 *
 * Pure module: importable from Node tests and edge middleware alike.
 */

import { createHash, timingSafeEqual } from "node:crypto";

/** Constant-time string equality. Empty or missing values never match. */
export function timingSafeStringEqual(
  provided: string | null | undefined,
  expected: string | null | undefined
): boolean {
  if (!provided || !expected) return false;

  const providedHash = createHash("sha256").update(provided, "utf8").digest();
  const expectedHash = createHash("sha256").update(expected, "utf8").digest();
  return timingSafeEqual(providedHash, expectedHash);
}

/** Reads a cron secret from `x-cron-secret` or `Authorization: Bearer …`. */
export function extractCronSecret(headers: Headers): string | null {
  const headerSecret = headers.get("x-cron-secret");
  if (headerSecret) return headerSecret;

  const authorization = headers.get("authorization");
  if (authorization?.startsWith("Bearer ")) {
    return authorization.slice("Bearer ".length);
  }
  return null;
}

/**
 * Authorises a cron request against CRON_SECRET using a constant-time
 * compare. Returns false when the secret is not configured (fail closed).
 */
export function isAuthorizedCron(headers: Headers, secret: string | null): boolean {
  if (!secret) return false;
  return timingSafeStringEqual(extractCronSecret(headers), secret);
}
