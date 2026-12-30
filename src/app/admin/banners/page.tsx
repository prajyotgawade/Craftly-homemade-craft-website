"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Plus,
  Pencil,
  Trash2,
  GripVertical,
  ArrowUp,
  ArrowDown,
  Image as ImageIcon,
  Sparkles,
  AlertCircle,
} from "lucide-react";
import type { BannerSlide } from "@/types";
import { useAdminUser } from "@/components/admin/AdminLayout";
import { adminRepository, AdminValidationError } from "@/lib/repositories/adminRepositories";
import {
  AdminErrorState,
  AdminOnlyNotice,
  AdminPageHeader,
  AdminSkeleton,
} from "@/components/admin/AdminUI";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { Input } from "@/components/ui/Input";
import { Textarea } from "@/components/ui/Textarea";
import { Select } from "@/components/ui/Select";
import { Switch } from "@/components/ui/Switch";
import { Modal } from "@/components/ui/Modal";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { EmptyState } from "@/components/ui/EmptyState";
import { useToast } from "@/components/ui/Toast";
import { subscribeToDataUpdates } from "@/lib/repositories/mockStore";
import { cn } from "@/lib/utils";
import { isDisplayableImageSource } from "@/lib/images";
import { ImageUploader } from "@/components/admin/ImageUploader";
import { imageStorageService } from "@/lib/admin/imageStorage";
import { BANNER_FOLDER } from "@/lib/imagekit/folders";

const GRADIENT_PRESETS = [
  { value: "from-[#C8553D] via-[#B84E37] to-[#8C3A27]", label: "Terracotta" },
  { value: "from-[#994729] via-[#853D22] to-[#5C2A18]", label: "Clay" },
  { value: "from-[#7A4B3A] via-[#63392A] to-[#45261C]", label: "Cocoa" },
  { value: "from-[#2F6B4F] via-[#245740] to-[#183B2B]", label: "Forest" },
  { value: "from-[#3D5A80] via-[#324B6B] to-[#22364D]", label: "Indigo" },
  { value: "from-[#8A5A83] via-[#73496D] to-[#52324D]", label: "Plum" },
];

interface BannerFormState {
  badge: string;
  title: string;
  subtitle: string;
  ctaText: string;
  ctaLink: string;
  bgGradient: string;
  patternType: BannerSlide["patternType"];
  imageUrl: string;
  imageFileId: string | null;
  isActive: boolean;
}

const EMPTY_FORM: BannerFormState = {
  badge: "",
  title: "",
  subtitle: "",
  ctaText: "Explore Collection",
  ctaLink: "/categories",
  bgGradient: GRADIENT_PRESETS[0].value,
  patternType: "floral",
  imageUrl: "",
  imageFileId: null,
  isActive: true,
};

const BannerPreview: React.FC<{ banner: BannerFormState; compact?: boolean }> = ({
  banner,
  compact = false,
}) => (
  <div
    className={cn(
      "relative rounded-2xl overflow-hidden bg-gradient-to-br text-white flex flex-col justify-between",
      banner.bgGradient,
      compact ? "p-4 min-h-[150px]" : "p-6 min-h-[220px]"
    )}
  >
    {banner.imageUrl && isDisplayableImageSource(banner.imageUrl) && (
      <>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={banner.imageUrl}
          alt=""
          aria-hidden="true"
          className="absolute inset-0 h-full w-full object-cover opacity-45"
        />
        <div className="absolute inset-0 bg-gradient-to-r from-black/35 via-black/15 to-transparent" />
      </>
    )}
    <div className="absolute inset-0 opacity-15 pointer-events-none mix-blend-overlay">
      <svg width="100%" height="100%">
        <defs>
          <pattern id="adminBannerPattern" width="20" height="20" patternUnits="userSpaceOnUse">
            <circle cx="10" cy="10" r="1.5" fill="#FFFFFF" />
          </pattern>
        </defs>
        <rect width="100%" height="100%" fill="url(#adminBannerPattern)" />
      </svg>
    </div>
    <div className="relative z-10">
      {banner.badge && (
        <Badge
          variant="secondary"
          size="sm"
          dot
          className="bg-white/20 text-white border-white/30 backdrop-blur-sm"
        >
          <Sparkles className="w-3 h-3 mr-1" aria-hidden="true" />
          {banner.badge}
        </Badge>
      )}
    </div>
    <div className="relative z-10 max-w-xl space-y-2">
      <p className={cn("font-bold leading-tight", compact ? "text-body" : "text-h1")}>
        {banner.title || "Banner headline"}
      </p>
      <p className="text-caption text-white/90 line-clamp-2">
        {banner.subtitle || "A short supporting line for the promotion."}
      </p>
      <span className="inline-flex items-center rounded-lg bg-white text-text-primary px-3 py-1.5 text-caption font-semibold">
        {banner.ctaText || "Shop now"}
      </span>
    </div>
  </div>
);

export default function AdminBannersPage() {
  const adminUser = useAdminUser();
  const { showToast } = useToast();
  const isAdmin = adminUser.role === "admin";

  const [banners, setBanners] = useState<BannerSlide[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<BannerSlide | null>(null);
  const [form, setForm] = useState<BannerFormState>(EMPTY_FORM);
  const [formError, setFormError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<BannerSlide | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [dragId, setDragId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [pendingUploads, setPendingUploads] = useState(0);
  // Image the banner had when the modal opened; deleted after a successful
  // save only when the admin replaced or removed it.
  const initialImageRef = useRef<{ url: string; fileId: string | null } | null>(null);

  const load = useCallback(async () => {
    if (!isAdmin) {
      setIsLoading(false);
      return;
    }
    setIsLoading(true);
    setError(null);
    try {
      setBanners(await adminRepository.listBanners(adminUser.role));
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Could not load banners.");
    } finally {
      setIsLoading(false);
    }
  }, [adminUser.role, isAdmin]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (!isAdmin) return;
    const unsubscribe = subscribeToDataUpdates((scope) => {
      if (!scope || scope === "banners") void load();
    });
    return unsubscribe;
  }, [isAdmin, load]);

  const openCreate = () => {
    setEditing(null);
    setForm(EMPTY_FORM);
    setFormError(null);
    initialImageRef.current = null;
    setModalOpen(true);
  };

  const openEdit = (banner: BannerSlide) => {
    setEditing(banner);
    initialImageRef.current = banner.imageUrl
      ? { url: banner.imageUrl, fileId: banner.imageFileId ?? null }
      : null;
    setForm({
      badge: banner.badge || "",
      title: banner.title,
      subtitle: banner.subtitle,
      ctaText: banner.ctaText,
      ctaLink: banner.ctaLink,
      bgGradient: banner.bgGradient,
      patternType: banner.patternType,
      imageUrl: banner.imageUrl || "",
      imageFileId: banner.imageFileId ?? null,
      isActive: banner.isActive !== false,
    });
    setFormError(null);
    setModalOpen(true);
  };

  const saveBanner = async () => {
    if (!form.title.trim() || !form.subtitle.trim() || !form.ctaText.trim() || !form.ctaLink.trim()) {
      setFormError("Headline, subtitle, CTA text and CTA link are required.");
      return;
    }
    if (pendingUploads > 0) {
      setFormError("Wait for the image upload to finish before saving.");
      return;
    }
    setIsSaving(true);
    setFormError(null);
    try {
      await adminRepository.saveBanner(
        adminUser.role,
        adminUser.sellerId,
        {
          badge: form.badge,
          title: form.title,
          subtitle: form.subtitle,
          ctaText: form.ctaText,
          ctaLink: form.ctaLink,
          bgGradient: form.bgGradient,
          patternType: form.patternType,
          imageUrl: form.imageUrl,
          imageFileId: form.imageFileId,
          isActive: form.isActive,
        },
        editing?.id
      );

      // Replace/delete the old asset only after a successful save; a failed
      // delete is logged server-side and never blocks the admin.
      const before = initialImageRef.current;
      if (before && before.url !== form.imageUrl) {
        void imageStorageService
          .delete({ url: before.url, fileId: before.fileId })
          .catch(() => undefined);
      }
      initialImageRef.current = form.imageUrl
        ? { url: form.imageUrl, fileId: form.imageFileId }
        : null;

      showToast({
        type: "success",
        title: editing ? "Banner updated" : "Banner added",
        description: "The storefront hero reflects this change immediately.",
      });
      setModalOpen(false);
      await load();
    } catch (saveError) {
      setFormError(
        saveError instanceof AdminValidationError || saveError instanceof Error
          ? saveError.message
          : "Could not save the banner."
      );
    } finally {
      setIsSaving(false);
    }
  };

  const toggleActive = async (banner: BannerSlide, active: boolean) => {
    setBusyId(banner.id);
    try {
      await adminRepository.setBannerActive(
        adminUser.role,
        adminUser.sellerId,
        banner.id,
        active
      );
      showToast({
        type: "success",
        title: active ? "Banner activated" : "Banner hidden",
        description: `${banner.title} is ${active ? "live" : "hidden"} in the storefront.`,
      });
      await load();
    } catch (toggleError) {
      showToast({
        type: "error",
        title: "Could not update banner",
        description: toggleError instanceof Error ? toggleError.message : "Try again.",
      });
    } finally {
      setBusyId(null);
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setIsDeleting(true);
    try {
      await adminRepository.deleteBanner(
        adminUser.role,
        adminUser.sellerId,
        deleteTarget.id
      );
      showToast({ type: "success", title: "Banner deleted" });
      setDeleteTarget(null);
      await load();
    } catch (deleteError) {
      showToast({
        type: "error",
        title: "Could not delete banner",
        description: deleteError instanceof Error ? deleteError.message : "Try again.",
      });
    } finally {
      setIsDeleting(false);
    }
  };

  const persistOrder = async (ordered: BannerSlide[]) => {
    setBanners(ordered);
    try {
      await adminRepository.reorderBanners(
        adminUser.role,
        adminUser.sellerId,
        ordered.map((banner) => banner.id)
      );
    } catch (reorderError) {
      showToast({
        type: "error",
        title: "Could not reorder banners",
        description: reorderError instanceof Error ? reorderError.message : "Try again.",
      });
      await load();
    }
  };

  const moveBanner = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= banners.length) return;
    const next = [...banners];
    const [item] = next.splice(index, 1);
    next.splice(target, 0, item);
    void persistOrder(next);
  };

  const handleDrop = (targetId: string) => {
    if (!dragId || dragId === targetId) {
      setDragId(null);
      return;
    }
    const fromIndex = banners.findIndex((banner) => banner.id === dragId);
    const toIndex = banners.findIndex((banner) => banner.id === targetId);
    if (fromIndex === -1 || toIndex === -1) {
      setDragId(null);
      return;
    }
    const next = [...banners];
    const [item] = next.splice(fromIndex, 1);
    next.splice(toIndex, 0, item);
    setDragId(null);
    void persistOrder(next);
  };

  const patternOptions = useMemo(
    () => [
      { value: "floral", label: "Floral" },
      { value: "dots", label: "Dots" },
      { value: "waves", label: "Waves" },
    ],
    []
  );

  if (!isAdmin) {
    return (
      <div>
        <AdminPageHeader title="Banners" />
        <AdminOnlyNotice feature="Storefront banners" />
      </div>
    );
  }

  return (
    <div>
      <AdminPageHeader
        title="Banners"
        description="Manage the home-page hero carousel. Active banners appear in display order."
        actions={
          <Button variant="primary" size="md" leftIcon={<Plus className="w-4 h-4" />} onClick={openCreate}>
            Add banner
          </Button>
        }
      />

      {error ? (
        <AdminErrorState message={error} onRetry={() => void load()} />
      ) : isLoading ? (
        <AdminSkeleton rows={4} />
      ) : banners.length === 0 ? (
        <EmptyState
          icon={<ImageIcon className="w-10 h-10" />}
          title="No banners yet"
          description="Add a hero banner to promote a collection or campaign."
          actionLabel="Add banner"
          onAction={openCreate}
        />
      ) : (
        <div className="space-y-3">
          {banners.map((banner, index) => (
            <Card
              key={banner.id}
              draggable
              onDragStart={() => setDragId(banner.id)}
              onDragOver={(event) => event.preventDefault()}
              onDrop={() => handleDrop(banner.id)}
              onDragEnd={() => setDragId(null)}
              className={cn("p-3 sm:p-4", dragId === banner.id && "opacity-50", banner.isActive === false && "opacity-70")}
            >
              <div className="flex flex-col sm:flex-row gap-3">
                <div className="flex items-start gap-2 sm:items-center">
                  <span className="hidden sm:inline-flex text-text-muted cursor-grab active:cursor-grabbing mt-1" aria-hidden="true">
                    <GripVertical className="w-5 h-5" />
                  </span>
                  <span className="inline-flex items-center justify-center w-7 h-7 rounded-lg bg-surface-soft text-text-secondary text-[11px] font-bold shrink-0">
                    {index + 1}
                  </span>
                </div>

                <div className="flex-1 min-w-0">
                  <BannerPreview
                    compact
                    banner={{
                      badge: banner.badge || "",
                      title: banner.title,
                      subtitle: banner.subtitle,
                      ctaText: banner.ctaText,
                      ctaLink: banner.ctaLink,
                      bgGradient: banner.bgGradient,
                      patternType: banner.patternType,
                      imageUrl: banner.imageUrl || "",
                      imageFileId: banner.imageFileId ?? null,
                      isActive: banner.isActive !== false,
                    }}
                  />
                  <div className="mt-2 flex items-center gap-2 flex-wrap">
                    <p className="text-[11px] text-text-muted truncate">CTA: {banner.ctaLink}</p>
                    {banner.isActive === false && <Badge variant="muted" size="sm">Hidden</Badge>}
                  </div>
                </div>

                <div className="flex items-center justify-between sm:flex-col sm:items-end gap-2">
                  <Switch
                    checked={banner.isActive !== false}
                    onCheckedChange={(checked) => void toggleActive(banner, checked)}
                    disabled={busyId === banner.id}
                    aria-label={`${banner.isActive !== false ? "Hide" : "Show"} ${banner.title}`}
                  />
                  <div className="flex items-center gap-1">
                    <div className="hidden sm:flex flex-col">
                      <button
                        type="button"
                        onClick={() => moveBanner(index, -1)}
                        disabled={index === 0}
                        aria-label={`Move ${banner.title} up`}
                        className="inline-flex items-center justify-center w-8 h-7 rounded text-text-secondary hover:bg-surface-soft disabled:opacity-30"
                      >
                        <ArrowUp className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => moveBanner(index, 1)}
                        disabled={index === banners.length - 1}
                        aria-label={`Move ${banner.title} down`}
                        className="inline-flex items-center justify-center w-8 h-7 rounded text-text-secondary hover:bg-surface-soft disabled:opacity-30"
                      >
                        <ArrowDown className="w-4 h-4" />
                      </button>
                    </div>
                    <button
                      type="button"
                      onClick={() => openEdit(banner)}
                      aria-label={`Edit ${banner.title}`}
                      className="inline-flex items-center justify-center w-10 h-10 rounded-xl text-text-secondary hover:bg-surface-soft hover:text-primary"
                    >
                      <Pencil className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(banner)}
                      aria-label={`Delete ${banner.title}`}
                      className="inline-flex items-center justify-center w-10 h-10 rounded-xl text-text-secondary hover:bg-status-error-subtle hover:text-status-error"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}

      <Modal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? "Edit banner" : "Add banner"}
        description="Preview updates live as you type. The hero carousel uses the display order shown here."
        size="lg"
      >
        <div className="space-y-4 max-h-[70vh] overflow-y-auto pr-1">
          {formError && (
            <div role="alert" className="flex items-start gap-2 rounded-xl bg-status-error-subtle border border-status-error/30 p-3 text-caption text-status-error">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{formError}</span>
            </div>
          )}

          <BannerPreview banner={form} />

          <Input
            label="Badge (optional)"
            value={form.badge}
            onChange={(event) => setForm((current) => ({ ...current, badge: event.target.value }))}
            placeholder="e.g. Festive Collection 2026"
          />
          <Input
            label="Headline"
            value={form.title}
            onChange={(event) => setForm((current) => ({ ...current, title: event.target.value }))}
            placeholder="Handmade with Love, Rooted in Indian Craft"
            required
          />
          <Textarea
            label="Subtitle"
            value={form.subtitle}
            onChange={(event) => setForm((current) => ({ ...current, subtitle: event.target.value }))}
            rows={2}
            required
          />
          <div className="grid gap-4 sm:grid-cols-2">
            <Input
              label="CTA text"
              value={form.ctaText}
              onChange={(event) => setForm((current) => ({ ...current, ctaText: event.target.value }))}
              required
            />
            <Input
              label="CTA link"
              value={form.ctaLink}
              onChange={(event) => setForm((current) => ({ ...current, ctaLink: event.target.value }))}
              placeholder="/categories"
              required
            />
          </div>
          <Select
            label="Background"
            options={GRADIENT_PRESETS}
            value={form.bgGradient}
            onChange={(event) => setForm((current) => ({ ...current, bgGradient: event.target.value }))}
          />
          <Select
            label="Pattern"
            options={patternOptions}
            value={form.patternType}
            onChange={(event) =>
              setForm((current) => ({
                ...current,
                patternType: event.target.value as BannerSlide["patternType"],
              }))
            }
          />
          <div className="rounded-xl border border-border bg-surface-soft/40 p-3">
            <ImageUploader
              value={
                form.imageUrl
                  ? [{ url: form.imageUrl, fileId: form.imageFileId, alt: null }]
                  : []
              }
              onChange={(images) =>
                setForm((current) => ({
                  ...current,
                  imageUrl: images[0]?.url ?? "",
                  imageFileId: images[0]?.fileId ?? null,
                }))
              }
              maxImages={1}
              label="Banner image"
              uploadFolder={BANNER_FOLDER}
              showAlt={false}
              hint="Shown behind the hero copy. JPG, PNG or WebP, up to 5 MB."
              onPendingUploadsChange={setPendingUploads}
            />
          </div>
          <div className="flex items-center justify-between gap-3 rounded-xl bg-surface-soft px-3 py-2">
            <div>
              <p className="text-body-sm font-medium text-text-primary">Active</p>
              <p className="text-[11px] text-text-muted">Show in the storefront hero carousel</p>
            </div>
            <Switch
              checked={form.isActive}
              onCheckedChange={(checked) => setForm((current) => ({ ...current, isActive: checked }))}
              aria-label="Banner active"
            />
          </div>
          <div className="flex gap-2 pt-1">
            <Button variant="outline" size="md" fullWidth onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              size="md"
              fullWidth
              isLoading={isSaving}
              disabled={pendingUploads > 0}
              onClick={() => void saveBanner()}
            >
              {pendingUploads > 0
                ? "Uploading image…"
                : editing
                  ? "Save changes"
                  : "Add banner"}
            </Button>
          </div>
        </div>
      </Modal>

      <ConfirmDialog
        isOpen={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={confirmDelete}
        title="Delete banner?"
        description={
          deleteTarget
            ? `${deleteTarget.title} will be removed from the home-page carousel.`
            : undefined
        }
        confirmLabel="Delete banner"
        variant="danger"
        isLoading={isDeleting}
      />
    </div>
  );
}
