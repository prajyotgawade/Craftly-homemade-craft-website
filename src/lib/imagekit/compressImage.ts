/**
 * Browser-side image compression (client only — uses the canvas API).
 *
 * Large phone photos are resized to a 1600px longest side and re-encoded at
 * ~0.85 quality before upload so sellers push a few hundred KB instead of
 * several MB. PNGs are re-encoded as WebP to keep alpha transparency.
 */

const MAX_DIMENSION = 1600;
const QUALITY = 0.85;

async function decode(file: File): Promise<ImageBitmap | HTMLImageElement> {
  if (typeof createImageBitmap === "function") {
    // `imageOrientation: "from-image"` honours EXIF rotation on phones.
    return createImageBitmap(file, { imageOrientation: "from-image" });
  }
  const url = URL.createObjectURL(file);
  try {
    return await new Promise<HTMLImageElement>((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error("That file is not a valid image."));
      image.src = url;
    });
  } finally {
    URL.revokeObjectURL(url);
  }
}

function toBlob(canvas: HTMLCanvasElement, type: string, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob(resolve, type, quality));
}

/**
 * Returns a resized, re-encoded copy of the file (or the original when it is
 * already small enough). Throws a friendly error when the file cannot be
 * decoded as an image.
 */
export async function compressImage(file: File): Promise<Blob> {
  let source: CanvasImageSource;
  try {
    source = await decode(file);
  } catch {
    throw new Error("That file is not a valid image.");
  }

  const width = source instanceof HTMLImageElement ? source.naturalWidth : source.width;
  const height =
    source instanceof HTMLImageElement ? source.naturalHeight : source.height;
  if (!width || !height) {
    throw new Error("That file is not a valid image.");
  }

  const scale = Math.min(1, MAX_DIMENSION / Math.max(width, height));
  const targetWidth = Math.max(1, Math.round(width * scale));
  const targetHeight = Math.max(1, Math.round(height * scale));

  const canvas = document.createElement("canvas");
  canvas.width = targetWidth;
  canvas.height = targetHeight;
  const context = canvas.getContext("2d");
  if (!context) return file;
  context.drawImage(source, 0, 0, targetWidth, targetHeight);
  if (source instanceof ImageBitmap) source.close();

  // Keep JPEG as JPEG; convert PNG/WebP to WebP (alpha-safe, much smaller).
  const targetType =
    file.type === "image/png" ? "image/webp" : file.type === "image/webp" ? "image/webp" : "image/jpeg";
  const blob = await toBlob(canvas, targetType, QUALITY);
  if (!blob) return file;
  // Older browsers may silently fall back to PNG — then keep the original.
  if (targetType === "image/webp" && blob.type !== "image/webp") return file;
  return blob;
}
