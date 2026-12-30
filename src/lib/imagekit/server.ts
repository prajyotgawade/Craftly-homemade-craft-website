/**
 * Server-only ImageKit SDK wrapper.
 *
 * The private API key lives exclusively in this module: it is read from the
 * environment, never logged, and `server-only` makes any client import fail
 * the build, so it can never reach the browser bundle.
 */
import "server-only";
import ImageKit from "@imagekit/nodejs";

let client: ImageKit | null = null;

/** True when the server has what it needs to sign uploads. */
export function imagekitConfigured(): boolean {
  return Boolean(process.env.IMAGEKIT_PRIVATE_KEY);
}

/** Lazily-created SDK client (the SDK also reads IMAGEKIT_PRIVATE_KEY itself). */
export function getImageKitClient(): ImageKit {
  if (!imagekitConfigured()) {
    throw new Error("Image uploads are not configured on this server.");
  }
  if (!client) {
    client = new ImageKit({
      privateKey: process.env.IMAGEKIT_PRIVATE_KEY as string,
    });
  }
  return client;
}

/**
 * Signs short-lived upload credentials. `expire` is a duration in seconds
 * from now; the SDK returns the absolute Unix timestamp in the result.
 */
export function signUploadAuthParams(ttlSeconds: number): {
  token: string;
  expire: number;
  signature: string;
} {
  return getImageKitClient().helper.getAuthenticationParameters(
    undefined,
    ttlSeconds
  );
}
