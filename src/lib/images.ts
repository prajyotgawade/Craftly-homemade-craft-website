/**
 * Image helpers shared by the storefront, the admin image field and the
 * next/image loader.
 *
 * Phase 8C serves catalog images from ImageKit. Everything that builds a
 * transformed ImageKit URL goes through `buildImageUrl` so no component
 * hand-writes URL query strings. Pure module: safe to import from server
 * actions, route handlers and client components.
 */
import type { ImageAsset } from "@/types";

const HTTP_URL = /^https?:\/\//i;
const ROOT_RELATIVE = /^\/(?!\/)/;
const DATA_OR_BLOB = /^(data:image\/|blob:)/i;

/** ImageKit account endpoint, e.g. https://ik.imagekit.io/craftly (public). */
export const IMAGEKIT_URL_ENDPOINT = (
  process.env.NEXT_PUBLIC_IMAGEKIT_URL_ENDPOINT || ""
).replace(/\/+$/, "");

/** 1x1 cream PNG used as the blur placeholder while images stream in. */
export const IMAGE_BLUR_DATA_URL =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGP4+/UxAAXIAtYCjEekAAAAAElFTkSuQmCC";

/** Responsive `sizes` values so each surface requests the right width. */
export const IMAGE_SIZES = {
  productCard: "(max-width: 640px) 45vw, (max-width: 1024px) 30vw, 280px",
  galleryMain: "(max-width: 1024px) 100vw, 50vw",
  galleryThumb: "64px",
  galleryLightbox: "(max-width: 768px) 90vw, 480px",
  rowThumbnail: "96px",
  heroBanner: "100vw",
  categoryTile: "(max-width: 640px) 48px, 56px",
} as const;

/** True when a catalog image value can be rendered as a real <img> source. */
export function isDisplayableImageSource(
  source: string | null | undefined
): boolean {
  if (!source) return false;
  const value = source.trim();
  if (!value) return false;
  return (
    HTTP_URL.test(value) ||
    ROOT_RELATIVE.test(value) ||
    DATA_OR_BLOB.test(value)
  );
}

/** True for sources next/image can optimize (http(s) or site paths). */
export function isOptimizableImageSource(
  source: string | null | undefined
): boolean {
  if (!source) return false;
  const value = source.trim();
  if (!value || DATA_OR_BLOB.test(value)) return false;
  return HTTP_URL.test(value) || ROOT_RELATIVE.test(value);
}

/** True when the source is hosted on the configured ImageKit endpoint. */
export function isImageKitUrl(source: string | null | undefined): boolean {
  if (!source || !IMAGEKIT_URL_ENDPOINT) return false;
  return source.trim().startsWith(`${IMAGEKIT_URL_ENDPOINT}/`);
}

/**
 * Validates a pasted admin image URL. Only http(s) URLs and same-site absolute
 * paths are accepted; protocol-relative, javascript: and data: URLs are not.
 */
export function sanitizeImageUrl(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const value = raw.trim();
  if (!value || value.length > 2000) return null;
  if (/[\u0000-\u001f\u007f\\]/.test(value)) return null;

  if (ROOT_RELATIVE.test(value)) {
    return value;
  }

  if (!HTTP_URL.test(value)) return null;

  try {
    const url = new URL(value);
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    if (!url.hostname) return null;
    return url.toString();
  } catch {
    return null;
  }
}

// ----------------------------------------------------------- image assets

/**
 * Normalises one stored image value into an `ImageAsset`.
 * Accepts legacy plain-string rows (pre-8C) and current `{url, fileId, alt}`
 * objects; anything unusable returns null.
 */
export function normalizeImageAsset(value: unknown): ImageAsset | null {
  if (typeof value === "string") {
    const url = value.trim();
    return url ? { url, fileId: null, alt: null } : null;
  }
  if (value && typeof value === "object" && !Array.isArray(value)) {
    const record = value as { url?: unknown; fileId?: unknown; alt?: unknown };
    if (typeof record.url !== "string" || !record.url.trim()) return null;
    return {
      url: record.url.trim(),
      fileId:
        typeof record.fileId === "string" && record.fileId
          ? record.fileId
          : null,
      alt: typeof record.alt === "string" && record.alt ? record.alt : null,
    };
  }
  return null;
}

/** Normalises a stored image list, dropping unusable entries. */
export function normalizeImageAssets(value: unknown): ImageAsset[] {
  if (!Array.isArray(value)) return [];
  return value
    .map(normalizeImageAsset)
    .filter((asset): asset is ImageAsset => asset !== null);
}

// ------------------------------------------------------------ transforms

export interface ImageTransformOptions {
  /** Target width in pixels; ImageKit crops to the closest supported size. */
  width?: number;
  /** JPEG/WebP quality, 1-100. Defaults to 80. */
  quality?: number;
}

/**
 * Builds the delivery URL for a catalog image. ImageKit sources get a `tr=`
 * transformation (width, quality, auto format); local placeholders, data URLs
 * and mock motif keys are returned unchanged.
 */
export function buildImageUrl(
  source: string | null | undefined,
  options: ImageTransformOptions = {}
): string {
  if (!source) return "";
  const src = source.trim();
  if (!isImageKitUrl(src)) return src;

  const { width, quality = 80 } = options;
  const parts: string[] = [];
  if (Number.isFinite(width) && (width as number) > 0) {
    parts.push(`w-${Math.round(width as number)}`);
  }
  if (Number.isFinite(quality) && quality > 0) {
    parts.push(`q-${Math.round(quality)}`);
  }
  parts.push("f-auto");

  const path = src.slice(IMAGEKIT_URL_ENDPOINT.length);
  const separator = path.includes("?") ? "&" : "?";
  return `${IMAGEKIT_URL_ENDPOINT}${path}${separator}tr=${parts.join(",")}`;
}

// ------------------------------------------------------------- validation

export const MAX_IMAGE_FILE_BYTES = 5 * 1024 * 1024;
export const MAX_PRODUCT_IMAGES = 8;
export const ALLOWED_IMAGE_MIME_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
] as const;
const ALLOWED_EXTENSIONS = ["jpg", "jpeg", "png", "webp"];

export interface ImageFileLike {
  name?: string;
  type?: string;
  size?: number;
}

/**
 * How many more images still fit in a list (never negative). The uploader
 * counts committed images plus in-flight uploads against the cap.
 */
export function remainingImageSlots(
  usedCount: number,
  maxImages: number = MAX_PRODUCT_IMAGES
): number {
  return Math.max(0, maxImages - usedCount);
}

export type ImageValidation = { ok: true } | { ok: false; message: string };

/**
 * Validates an image before compression/upload: JPG, PNG or WebP only and at
 * most 5 MB. Used by both the admin uploader and the mock storage service.
 */
export function validateImageFile(
  file: ImageFileLike,
  maxBytes = MAX_IMAGE_FILE_BYTES
): ImageValidation {
  const type = (file.type || "").toLowerCase();
  const extension = (file.name || "").split(".").pop()?.toLowerCase() || "";
  const typeAllowed =
    (ALLOWED_IMAGE_MIME_TYPES as readonly string[]).includes(type) ||
    (!type && ALLOWED_EXTENSIONS.includes(extension));

  if (!typeAllowed) {
    return {
      ok: false,
      message: "Only JPG, PNG or WebP images can be uploaded.",
    };
  }
  if (typeof file.size === "number" && file.size > maxBytes) {
    return {
      ok: false,
      message: "That image is larger than 5 MB. Please pick a smaller file.",
    };
  }
  if (typeof file.size === "number" && file.size === 0) {
    return { ok: false, message: "That file is empty. Please pick an image." };
  }
  return { ok: true };
}

/**
 * Builds a safe, unique ImageKit file name: no path segments, only
 * lowercase letters, digits, dots and dashes, plus a random suffix.
 */
export function buildUploadFileName(
  originalName: string,
  mimeType?: string
): string {
  const rawBase = (originalName || "image").split(/[\\/]/).pop() || "image";
  const dotIndex = rawBase.lastIndexOf(".");
  const stem = dotIndex > 0 ? rawBase.slice(0, dotIndex) : rawBase;
  const extensionFromName = dotIndex > 0 ? rawBase.slice(dotIndex + 1) : "";

  const extensionMap: Record<string, string> = {
    "image/jpeg": "jpg",
    "image/png": "png",
    "image/webp": "webp",
  };
  const extension =
    extensionMap[(mimeType || "").toLowerCase()] ||
    (ALLOWED_EXTENSIONS.includes(extensionFromName.toLowerCase())
      ? extensionFromName.toLowerCase()
      : "jpg");

  const safeStem =
    stem
      .toLowerCase()
      .replace(/[^a-z0-9.-]+/g, "-")
      .replace(/-+/g, "-")
      .replace(/^[-.]+|[-.]+$/g, "")
      .slice(0, 40) || "image";

  const suffix =
    typeof crypto !== "undefined" && "randomUUID" in crypto
      ? crypto.randomUUID().replace(/-/g, "").slice(0, 12)
      : `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;

  return `${safeStem}-${suffix}.${extension}`;
}
