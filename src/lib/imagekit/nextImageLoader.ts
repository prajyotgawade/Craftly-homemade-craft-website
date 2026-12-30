/**
 * Custom next/image loader (wired in next.config.mjs as images.loaderFile).
 * ImageKit sources are resized/compressed via ImageKit URL transformations;
 * local placeholders pass through untouched. The URL logic lives in
 * @/lib/images so nothing else hand-writes transformation strings.
 */
import { buildImageUrl } from "../images";

export default function imagekitLoader({
  src,
  width,
  quality,
}: {
  src: string;
  width: number;
  quality?: number;
}): string {
  return buildImageUrl(src, { width, quality });
}
