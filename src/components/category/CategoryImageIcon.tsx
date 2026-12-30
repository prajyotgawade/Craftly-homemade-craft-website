"use client";

import React, { useState } from "react";
import Image from "next/image";
import {
  IMAGE_BLUR_DATA_URL,
  isDisplayableImageSource,
  isOptimizableImageSource,
} from "@/lib/images";

export interface CategoryImageIconProps {
  imageUrl?: string | null;
  /** Icon rendered when there is no usable category image (or it fails). */
  fallback: React.ReactNode;
  /** Responsive sizes for next/image. */
  sizes: string;
  /** Marks the category image as decorative (the name sits next to it). */
  decorative?: boolean;
}

/**
 * Renders a category's uploaded image inside a fixed-size icon box, falling
 * back to the caller's icon/gradient (and finally the branded placeholder)
 * when there is no image or it fails to load. The box never changes size, so
 * there is no layout shift.
 */
export const CategoryImageIcon: React.FC<CategoryImageIconProps> = ({
  imageUrl,
  fallback,
  sizes,
  decorative = true,
}) => {
  const [failed, setFailed] = useState(false);

  if (failed || !imageUrl || !isDisplayableImageSource(imageUrl)) {
    return <>{fallback}</>;
  }

  const alt = decorative ? "" : `${imageUrl} category image`;

  if (!isOptimizableImageSource(imageUrl)) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={imageUrl}
        alt={alt}
        onError={() => setFailed(true)}
        className="absolute inset-0 h-full w-full object-cover"
      />
    );
  }

  return (
    <Image
      src={imageUrl}
      alt={alt}
      fill
      sizes={sizes}
      placeholder="blur"
      blurDataURL={IMAGE_BLUR_DATA_URL}
      onError={() => setFailed(true)}
      className="absolute inset-0 h-full w-full object-cover"
    />
  );
};
