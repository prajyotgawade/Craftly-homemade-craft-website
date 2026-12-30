"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  ImagePlus,
  GripVertical,
  Star,
  Trash2,
  ArrowLeft,
  ArrowRight,
  Loader2,
  RotateCcw,
  AlertCircle,
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import { ProductImage } from "@/components/product/ProductImage";
import { imageStorageService } from "@/lib/admin/imageStorage";
import type { ImageAsset } from "@/types";
import type { UploadedImage } from "@/types/admin";
import {
  MAX_IMAGE_FILE_BYTES,
  MAX_PRODUCT_IMAGES,
  isDisplayableImageSource,
  remainingImageSlots,
  validateImageFile,
} from "@/lib/images";
import { cn } from "@/lib/utils";

export interface ImageUploaderProps {
  /** Committed images; the first entry is the cover. */
  value: ImageAsset[];
  onChange: (images: ImageAsset[]) => void;
  maxImages?: number;
  error?: string;
  /** Field label; defaults to "Product images". */
  label?: string;
  /** Folder hint sent to the auth route (the server decides the real folder). */
  uploadFolder?: string;
  /** Extra helper line under the grid. */
  hint?: string;
  /** Hide the per-image alt input (categories and banners do not store alt). */
  showAlt?: boolean;
  /**
   * Reports how many uploads are currently in flight so forms can block
   * saving until everything has finished.
   */
  onPendingUploadsChange?: (pendingCount: number) => void;
}

/** An upload that has been accepted but not (yet) stored with the form. */
interface PendingUpload {
  id: string;
  file: File;
  previewUrl: string;
  progress: number;
  status: "uploading" | "error";
  error?: string;
}

function makeId(): string {
  return typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

export const ImageUploader: React.FC<ImageUploaderProps> = ({
  value,
  onChange,
  maxImages = MAX_PRODUCT_IMAGES,
  error,
  label = "Product images",
  uploadFolder,
  hint,
  showAlt = true,
  onPendingUploadsChange,
}) => {
  const inputRef = useRef<HTMLInputElement>(null);
  const dragIndex = useRef<number | null>(null);
  const [pending, setPending] = useState<PendingUpload[]>([]);
  const [batchError, setBatchError] = useState<string | null>(null);

  // Local mirror of `value` so concurrent uploads and quick edits always
  // build on the freshest list, even before the next render lands.
  const valueRef = useRef(value);
  valueRef.current = value;

  const uploadingCount = pending.filter(
    (item) => item.status === "uploading"
  ).length;

  useEffect(() => {
    onPendingUploadsChange?.(uploadingCount);
  }, [uploadingCount, onPendingUploadsChange]);

  const commit = (
    updater: (current: ImageAsset[]) => ImageAsset[]
  ): ImageAsset[] => {
    const next = updater(valueRef.current);
    valueRef.current = next;
    onChange(next);
    return next;
  };

  const updatePending = (
    id: string,
    patch: Partial<PendingUpload>
  ): void => {
    setPending((current) =>
      current.map((item) => (item.id === id ? { ...item, ...patch } : item))
    );
  };

  const dropPending = (id: string): void => {
    setPending((current) => {
      const target = current.find((item) => item.id === id);
      if (target) URL.revokeObjectURL(target.previewUrl);
      return current.filter((item) => item.id !== id);
    });
  };

  /** Uploads one file, reports progress, and commits it on success. */
  const runUpload = async (item: PendingUpload): Promise<void> => {
    try {
      const uploaded: UploadedImage = await imageStorageService.upload(
        item.file,
        {
          folder: uploadFolder,
          onProgress: (percent) => updatePending(item.id, { progress: percent }),
        }
      );
      commit((current) => [
        ...current,
        { url: uploaded.url, fileId: uploaded.fileId ?? null, alt: null },
      ]);
      dropPending(item.id);
    } catch (uploadFailure) {
      updatePending(item.id, {
        status: "error",
        progress: 0,
        error:
          uploadFailure instanceof Error
            ? uploadFailure.message
            : "Image upload failed. Please try again.",
      });
    }
  };

  const handleFiles = (files: FileList | null): void => {
    if (!files?.length) return;
    setBatchError(null);

    const selected = Array.from(files);
    const validationFailure = selected
      .map((file) => validateImageFile(file))
      .find((result) => !result.ok);
    if (validationFailure && !validationFailure.ok) {
      setBatchError(validationFailure.message);
      if (inputRef.current) inputRef.current.value = "";
      return;
    }

    const available = remainingImageSlots(
      valueRef.current.length + pending.length,
      maxImages
    );
    if (available <= 0) {
      setBatchError(`You can add up to ${maxImages} images.`);
      if (inputRef.current) inputRef.current.value = "";
      return;
    }

    const accepted = selected.slice(0, available);
    const entries: PendingUpload[] = accepted.map((file) => ({
      id: makeId(),
      file,
      previewUrl: URL.createObjectURL(file),
      progress: 0,
      status: "uploading" as const,
    }));

    setPending((current) => [...current, ...entries]);
    if (selected.length > available) {
      setBatchError(`Only ${available} more image(s) fit — up to ${maxImages} total.`);
    }
    if (inputRef.current) inputRef.current.value = "";

    // Parallel uploads; each tile keeps its own progress bar.
    void Promise.all(entries.map((entry) => runUpload(entry)));
  };

  const retryUpload = (item: PendingUpload): void => {
    updatePending(item.id, { status: "uploading", progress: 0, error: undefined });
    void runUpload({ ...item, status: "uploading", error: undefined });
  };

  const move = (from: number, to: number): void => {
    if (to < 0 || to >= value.length || from === to) return;
    commit((current) => {
      const next = [...current];
      const [item] = next.splice(from, 1);
      next.splice(to, 0, item);
      return next;
    });
  };

  const removeAt = (index: number): void => {
    commit((current) => current.filter((_, i) => i !== index));
  };

  const setAlt = (index: number, alt: string): void => {
    commit((current) =>
      current.map((item, i) =>
        i === index ? { ...item, alt: alt || null } : item
      )
    );
  };

  const totalCount = value.length + pending.length;
  const canAdd = remainingImageSlots(totalCount, maxImages) > 0;

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <label className="text-caption font-semibold text-text-primary">
          {label}
        </label>
        <span className="text-[11px] text-text-muted">
          {totalCount}/{maxImages} · first image is the cover
        </span>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
        {value.map((image, index) => (
          <div
            key={`${image.url.slice(0, 32)}-${index}`}
            draggable
            onDragStart={() => {
              dragIndex.current = index;
            }}
            onDragOver={(event) => event.preventDefault()}
            onDrop={() => {
              if (dragIndex.current !== null) move(dragIndex.current, index);
              dragIndex.current = null;
            }}
            className={cn(
              "relative rounded-2xl overflow-hidden border bg-surface group",
              index === 0 ? "border-primary" : "border-border"
            )}
          >
            <div className="relative aspect-square overflow-hidden">
              {isDisplayableImageSource(image.url) ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={image.url}
                  alt={image.alt || `Product image ${index + 1}`}
                  className="w-full h-full object-cover"
                />
              ) : (
                <ProductImage
                  imageKey={image.url}
                  title={image.alt || `Product image ${index + 1}`}
                  aspectRatio="1/1"
                  className="w-full"
                />
              )}

              <div className="absolute top-1.5 left-1.5 flex items-center gap-1">
                {index === 0 ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-primary text-white px-2 py-0.5 text-[10px] font-bold">
                    <Star className="w-3 h-3" aria-hidden="true" /> Cover
                  </span>
                ) : (
                  <span className="inline-flex items-center rounded-full bg-text-primary/70 text-white p-1">
                    <GripVertical className="w-3.5 h-3.5" aria-hidden="true" />
                  </span>
                )}
              </div>

              <div className="absolute inset-x-1.5 bottom-1.5 flex items-center justify-between gap-1">
                <div className="flex gap-1">
                  <button
                    type="button"
                    onClick={() => move(index, index - 1)}
                    disabled={index === 0}
                    aria-label={`Move image ${index + 1} left`}
                    className="inline-flex items-center justify-center w-8 h-8 rounded-lg bg-surface/95 text-text-primary shadow-soft-sm disabled:opacity-40"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => move(index, index + 1)}
                    disabled={index === value.length - 1}
                    aria-label={`Move image ${index + 1} right`}
                    className="inline-flex items-center justify-center w-8 h-8 rounded-lg bg-surface/95 text-text-primary shadow-soft-sm disabled:opacity-40"
                  >
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => removeAt(index)}
                  aria-label={`Remove image ${index + 1}`}
                  className="inline-flex items-center justify-center w-8 h-8 rounded-lg bg-status-error text-white shadow-soft-sm"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {showAlt && (
              <input
                type="text"
                value={image.alt ?? ""}
                onChange={(event) => setAlt(index, event.target.value)}
                aria-label={`Alt text for image ${index + 1}`}
                placeholder="Alt text (optional)"
                maxLength={160}
                className="w-full border-t border-border bg-surface px-2 py-1.5 text-[11px] text-text-primary placeholder:text-text-muted focus:outline-none focus:ring-1 focus:ring-inset focus:ring-primary"
              />
            )}
          </div>
        ))}

        {pending.map((item) => (
          <div
            key={item.id}
            className="relative rounded-2xl overflow-hidden border border-border bg-surface"
          >
            <div className="relative aspect-square overflow-hidden">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={item.previewUrl}
                alt=""
                className="w-full h-full object-cover"
              />
              {item.status === "uploading" && (
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-surface/70 backdrop-blur-xs">
                  <Loader2
                    className="w-5 h-5 animate-spin text-primary"
                    aria-hidden="true"
                  />
                  <span className="text-[11px] font-semibold text-text-primary">
                    {item.progress}%
                  </span>
                </div>
              )}
              {item.status === "error" && (
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-status-error-subtle/90 p-2 text-center">
                  <AlertCircle
                    className="w-5 h-5 text-status-error"
                    aria-hidden="true"
                  />
                  <span className="text-[10px] leading-tight text-status-error">
                    {item.error || "Upload failed."}
                  </span>
                  <div className="flex gap-1">
                    <button
                      type="button"
                      onClick={() => retryUpload(item)}
                      className="inline-flex items-center gap-1 rounded-full bg-surface px-2 py-1 text-[10px] font-bold text-text-primary shadow-soft-sm"
                    >
                      <RotateCcw className="w-3 h-3" aria-hidden="true" /> Retry
                    </button>
                    <button
                      type="button"
                      onClick={() => dropPending(item.id)}
                      aria-label="Discard failed upload"
                      className="inline-flex items-center justify-center rounded-full bg-status-error px-2 py-1 text-white shadow-soft-sm"
                    >
                      <Trash2 className="w-3 h-3" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              )}
            </div>

            {item.status === "uploading" && (
              <div
                className="h-1 bg-border"
                role="progressbar"
                aria-label={`Uploading ${item.file.name}`}
                aria-valuenow={item.progress}
                aria-valuemin={0}
                aria-valuemax={100}
              >
                <div
                  className="h-1 bg-primary transition-all duration-200"
                  style={{ width: `${item.progress}%` }}
                />
              </div>
            )}
          </div>
        ))}

        {canAdd && (
          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            className="flex flex-col items-center justify-center gap-1.5 aspect-square rounded-2xl border-2 border-dashed border-border bg-surface-soft/50 text-text-secondary hover:border-primary hover:text-primary transition-colors"
          >
            <ImagePlus className="w-6 h-6" aria-hidden="true" />
            <span className="text-[11px] font-semibold">Add image</span>
          </button>
        )}
      </div>

      <input
        ref={inputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        multiple
        className="sr-only"
        onChange={(event) => handleFiles(event.target.files)}
      />

      <p className="text-[11px] text-text-muted">
        {hint ||
          `JPG, PNG or WebP, up to ${
            MAX_IMAGE_FILE_BYTES / (1024 * 1024)
          } MB each. Images are resized to 1600px in the browser before upload.`}
      </p>

      {(batchError || error) && (
        <p role="alert" className="text-caption font-medium text-status-error">
          {batchError || error}
        </p>
      )}
    </div>
  );
};
