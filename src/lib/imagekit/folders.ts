/**
 * ImageKit folder policy (pure).
 *
 * Every upload lives under /craftly/... so that ownership checks at delete
 * time are a simple, testable prefix match:
 *   - sellers may only touch /craftly/products/{theirSellerId}/
 *   - admins may touch anything under /craftly/
 */

export const IMAGEKIT_ROOT_FOLDER = "/craftly";
export const CATEGORY_FOLDER = "/craftly/categories";
export const BANNER_FOLDER = "/craftly/banners";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type ImageKitRole = "admin" | "seller" | "customer";

/** Server-computed upload folder for a product image. */
export function productFolder(sellerId: string): string {
  return `${IMAGEKIT_ROOT_FOLDER}/products/${sellerId}`;
}

export type FolderResolution =
  | { ok: true; folder: string }
  | { ok: false; status: 401 | 403 };

/**
 * Resolves the folder an upload may target. The server always returns its own
 * answer: a seller asking for another seller's folder is clamped to their own,
 * and anything outside the seller's remit is rejected.
 */
export function resolveUploadFolder(input: {
  role: ImageKitRole;
  sellerId?: string | null;
  requested?: string | null;
}): FolderResolution {
  const { role, sellerId } = input;
  const requested = (input.requested || "").trim().replace(/\/+$/, "");

  if (role === "customer") return { ok: false, status: 403 };
  if (role === "seller") {
    if (!sellerId || !UUID_RE.test(sellerId)) return { ok: false, status: 403 };
    const ownFolder = productFolder(sellerId);
    if (requested === CATEGORY_FOLDER || requested === BANNER_FOLDER) {
      return { ok: false, status: 403 };
    }
    // Product uploads always land in the caller's own folder.
    return { ok: true, folder: ownFolder };
  }
  if (role === "admin") {
    if (!requested) {
      // Admin uploads with no explicit folder land in the product root;
      // admins may manage anything under /craftly/ anyway.
      return { ok: true, folder: `${IMAGEKIT_ROOT_FOLDER}/products` };
    }
    if (
      requested === CATEGORY_FOLDER ||
      requested === BANNER_FOLDER ||
      UUID_RE.test(requested.slice(`${IMAGEKIT_ROOT_FOLDER}/products/`.length))
    ) {
      return { ok: true, folder: requested };
    }
    return { ok: false, status: 403 };
  }
  return { ok: false, status: 401 };
}

/**
 * Delete permission: the caller may only remove a file that lives inside a
 * folder they own. `filePath` comes from ImageKit (never from the client).
 */
export function canDeleteImageFile(
  role: ImageKitRole,
  sellerId: string | null | undefined,
  filePath: string | null | undefined
): boolean {
  if (!filePath || !filePath.startsWith(`${IMAGEKIT_ROOT_FOLDER}/`)) {
    return false;
  }
  if (role === "admin") return true;
  if (role === "seller") {
    if (!sellerId || !UUID_RE.test(sellerId)) return false;
    return filePath.startsWith(`${productFolder(sellerId)}/`);
  }
  return false;
}
