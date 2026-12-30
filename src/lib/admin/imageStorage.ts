import type {
  ImageStorageService,
  ImageUploadOptions,
  UploadedImage,
} from "@/types/admin";
import { isSupabaseMode } from "@/lib/config/dataMode";
import {
  buildUploadFileName,
  isImageKitUrl,
  validateImageFile,
} from "@/lib/images";

/**
 * Image storage services.
 *
 * - Supabase mode → ImageKit: files are compressed in the browser, uploaded
 *   with short-lived credentials signed by GET /api/imagekit/auth, and
 *   removed later through a server action that re-verifies ownership.
 * - Mock mode → data URLs stored inside the mock product record (localStorage),
 *   exactly as before, so the demo works with no external account.
 */

const UPLOADS_KEY = "craftly_image_uploads_v1";

function rememberUpload(name: string): void {
  try {
    const raw = localStorage.getItem(UPLOADS_KEY);
    const uploads = raw ? (JSON.parse(raw) as string[]) : [];
    localStorage.setItem(
      UPLOADS_KEY,
      JSON.stringify([...uploads.slice(-49), `${Date.now()}-${name}`])
    );
  } catch {
    // Upload metadata is non-critical; the image itself is in the product.
  }
}

// ------------------------------------------------------------------- mock

const MOCK_MAX_DIMENSION = 1200;
const MOCK_JPEG_QUALITY = 0.8;

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error("Could not read that image."));
    reader.readAsDataURL(file);
  });
}

async function loadImage(file: File): Promise<HTMLImageElement> {
  const dataUrl = await readFileAsDataUrl(file);
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error("That file is not a valid image."));
    image.src = dataUrl;
  });
}

async function resizeToJpeg(file: File): Promise<string> {
  const image = await loadImage(file);
  const scale = Math.min(
    1,
    MOCK_MAX_DIMENSION / Math.max(image.width, image.height)
  );
  const width = Math.max(1, Math.round(image.width * scale));
  const height = Math.max(1, Math.round(image.height * scale));

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Image processing is not supported in this browser.");
  context.fillStyle = "#FFFFFF";
  context.fillRect(0, 0, width, height);
  context.drawImage(image, 0, 0, width, height);
  return canvas.toDataURL("image/jpeg", MOCK_JPEG_QUALITY);
}

class MockImageStorageService implements ImageStorageService {
  async upload(file: File, options?: ImageUploadOptions): Promise<UploadedImage> {
    const validation = validateImageFile(file);
    if (!validation.ok) throw new Error(validation.message);

    options?.onProgress?.(25);
    const dataUrl = await resizeToJpeg(file);
    options?.onProgress?.(90);
    rememberUpload(file.name);
    options?.onProgress?.(100);
    // Mock mode has no fileId: the "file" lives inside the product record.
    return { url: dataUrl, fileId: null };
  }

  async delete(ref: UploadedImage): Promise<void> {
    void ref;
    // Data URLs live in the product record; removing the image from the
    // product is sufficient in this mock implementation.
  }
}

// --------------------------------------------------------------- ImageKit

interface UploadAuthResponse {
  token: string;
  expire: number;
  signature: string;
  folder?: string;
  error?: string;
  message?: string;
}

async function fetchUploadAuth(
  folder: string | undefined
): Promise<UploadAuthResponse> {
  const query = folder ? `?folder=${encodeURIComponent(folder)}` : "";
  const response = await fetch(`/api/imagekit/auth${query}`, {
    cache: "no-store",
  });

  const body = (await response.json().catch(() => null)) as
    | UploadAuthResponse
    | null;

  if (!response.ok || !body?.token) {
    if (response.status === 429) {
      throw new Error(
        body?.message ||
          "Too many upload attempts. Please wait a few minutes and try again."
      );
    }
    if (response.status === 401 || response.status === 403) {
      throw new Error("You do not have permission to upload images.");
    }
    if (response.status === 503) {
      throw new Error(
        body?.message || "Image uploads are not set up yet on this server."
      );
    }
    throw new Error("Could not start the upload. Please try again.");
  }

  return body;
}

class ImageKitStorageService implements ImageStorageService {
  async upload(file: File, options?: ImageUploadOptions): Promise<UploadedImage> {
    const validation = validateImageFile(file);
    if (!validation.ok) throw new Error(validation.message);

    options?.onProgress?.(5);

    // Resize/re-encode in the browser first: sellers push a few hundred KB
    // instead of multi-megabyte phone photos.
    const { compressImage } = await import("@/lib/imagekit/compressImage");
    let payload: Blob;
    try {
      payload = await compressImage(file);
    } catch (compressionFailure) {
      throw new Error(
        compressionFailure instanceof Error
          ? compressionFailure.message
          : "That file could not be processed as an image."
      );
    }
    options?.onProgress?.(15);

    // Short-lived credentials, scoped to a folder the server chose.
    const auth = await fetchUploadAuth(options?.folder);

    const { upload } = await import("@imagekit/javascript");
    const fileName = buildUploadFileName(
      file.name,
      payload.type || file.type
    );

    const result = await upload({
      file: payload,
      fileName,
      folder: auth.folder || options?.folder,
      token: auth.token,
      expire: auth.expire,
      signature: auth.signature,
      publicKey: process.env.NEXT_PUBLIC_IMAGEKIT_PUBLIC_KEY || "",
      useUniqueFileName: true,
      onProgress: (event) => {
        if (!event.lengthComputable || !options?.onProgress) return;
        const percent = Math.round((event.loaded / event.total) * 100);
        // Keep the bar inside 15-99 while the remaining work is local.
        options.onProgress(Math.min(99, 15 + Math.round(percent * 0.84)));
      },
    });

    if (!result.url) {
      throw new Error("The upload finished but no image URL was returned.");
    }
    options?.onProgress?.(100);
    rememberUpload(fileName);
    return { url: result.url, fileId: result.fileId ?? null };
  }

  async delete(ref: UploadedImage): Promise<void> {
    if (!ref.fileId || !isImageKitUrl(ref.url)) return;
    // The server action re-verifies the caller's folder ownership, retries
    // once and never throws: a failed delete must not block the admin.
    const { deleteImageAssetAction } = await import(
      "@/lib/actions/catalogActions"
    );
    await deleteImageAssetAction({ url: ref.url, fileId: ref.fileId });
  }
}

export const imageStorageService: ImageStorageService = isSupabaseMode()
  ? new ImageKitStorageService()
  : new MockImageStorageService();
