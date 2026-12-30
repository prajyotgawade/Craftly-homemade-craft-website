"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Plus,
  Pencil,
  Trash2,
  GripVertical,
  ArrowUp,
  ArrowDown,
  Tag,
  Flower2,
  Gem,
  Flame,
  Palette,
  Scissors,
  Gift,
  Sparkles,
  Home,
  Shirt,
  Heart,
  Star,
  AlertCircle,
} from "lucide-react";
import type { CategoryWithCount } from "@/types/admin";
import type { Category, ImageAsset } from "@/types";
import { useAdminUser } from "@/components/admin/AdminLayout";
import { adminRepository, AdminValidationError } from "@/lib/repositories/adminRepositories";
import { ImageUploader } from "@/components/admin/ImageUploader";
import { imageStorageService } from "@/lib/admin/imageStorage";
import { CATEGORY_FOLDER } from "@/lib/imagekit/folders";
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
import { slugify } from "@/lib/repositories/mockStore";
import { subscribeToDataUpdates } from "@/lib/repositories/mockStore";
import { cn } from "@/lib/utils";

const ICON_OPTIONS: Record<string, React.ElementType> = {
  Flower2,
  Gem,
  Flame,
  Palette,
  Scissors,
  Gift,
  Sparkles,
  Home,
  Shirt,
  Heart,
  Star,
  Tag,
};

const COLOR_OPTIONS = [
  { value: "from-rose-100 to-amber-50", label: "Rose & amber" },
  { value: "from-amber-100 to-orange-50", label: "Amber & orange" },
  { value: "from-orange-100 to-stone-50", label: "Warm orange" },
  { value: "from-stone-100 to-orange-50", label: "Stone & sand" },
  { value: "from-emerald-100 to-lime-50", label: "Emerald & lime" },
  { value: "from-sky-100 to-indigo-50", label: "Sky & indigo" },
  { value: "from-purple-100 to-pink-50", label: "Purple & pink" },
];

interface CategoryFormState {
  name: string;
  slug: string;
  description: string;
  iconName: string;
  colorTheme: string;
  image: ImageAsset | null;
  isActive: boolean;
  isPopular: boolean;
}

const EMPTY_FORM: CategoryFormState = {
  name: "",
  slug: "",
  description: "",
  iconName: "Tag",
  colorTheme: COLOR_OPTIONS[0].value,
  image: null,
  isActive: true,
  isPopular: false,
};

export default function AdminCategoriesPage() {
  const adminUser = useAdminUser();
  const { showToast } = useToast();
  const isAdmin = adminUser.role === "admin";

  const [categories, setCategories] = useState<CategoryWithCount[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<CategoryWithCount | null>(null);
  const [form, setForm] = useState<CategoryFormState>(EMPTY_FORM);
  const [formError, setFormError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [slugTouched, setSlugTouched] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<CategoryWithCount | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [dragId, setDragId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [pendingUploads, setPendingUploads] = useState(0);
  // Image the category had when the modal opened; deleted after a successful
  // save only when the admin replaced or removed it.
  const initialImageRef = useRef<ImageAsset | null>(null);

  const load = useCallback(async () => {
    if (!isAdmin) {
      setIsLoading(false);
      return;
    }
    setIsLoading(true);
    setError(null);
    try {
      setCategories(await adminRepository.listCategories(adminUser.role));
    } catch (loadError) {
      setError(
        loadError instanceof Error ? loadError.message : "Could not load categories."
      );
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
      if (!scope || scope === "categories" || scope === "products") void load();
    });
    return unsubscribe;
  }, [isAdmin, load]);

  const openCreate = () => {
    setEditing(null);
    setForm(EMPTY_FORM);
    setSlugTouched(false);
    setFormError(null);
    initialImageRef.current = null;
    setModalOpen(true);
  };

  const openEdit = (category: CategoryWithCount) => {
    const image: ImageAsset | null = category.imageUrl
      ? {
          url: category.imageUrl,
          fileId: category.imageFileId ?? null,
          alt: null,
        }
      : null;
    setEditing(category);
    initialImageRef.current = image;
    setForm({
      name: category.name,
      slug: category.slug,
      description: category.description || "",
      iconName: category.iconName || "Tag",
      colorTheme: category.colorTheme || COLOR_OPTIONS[0].value,
      image,
      isActive: category.isActive,
      isPopular: Boolean(category.isPopular),
    });
    setSlugTouched(true);
    setFormError(null);
    setModalOpen(true);
  };

  const saveCategory = async () => {
    if (!form.name.trim()) {
      setFormError("Category name is required.");
      return;
    }
    if (!form.slug.trim()) {
      setFormError("Slug is required.");
      return;
    }
    if (pendingUploads > 0) {
      setFormError("Wait for the image upload to finish before saving.");
      return;
    }
    setIsSaving(true);
    setFormError(null);
    try {
      await adminRepository.saveCategory(
        adminUser.role,
        adminUser.sellerId,
        {
          name: form.name,
          slug: form.slug,
          description: form.description,
          iconName: form.iconName,
          colorTheme: form.colorTheme,
          imageUrl: form.image?.url ?? null,
          imageFileId: form.image?.fileId ?? null,
          isActive: form.isActive,
          isPopular: form.isPopular,
        },
        editing?.id
      );

      // Replace/delete the old asset only after a successful save; a failed
      // delete is logged server-side and never blocks the admin.
      const before = initialImageRef.current;
      if (before && before.url !== (form.image?.url ?? null)) {
        void imageStorageService
          .delete({ url: before.url, fileId: before.fileId ?? null })
          .catch(() => undefined);
      }
      initialImageRef.current = form.image;

      showToast({
        type: "success",
        title: editing ? "Category updated" : "Category added",
        description: `${form.name.trim()} is now reflected in the storefront.`,
      });
      setModalOpen(false);
      await load();
    } catch (saveError) {
      setFormError(
        saveError instanceof AdminValidationError || saveError instanceof Error
          ? saveError.message
          : "Could not save the category."
      );
    } finally {
      setIsSaving(false);
    }
  };

  const toggleActive = async (category: CategoryWithCount, active: boolean) => {
    setBusyId(category.id);
    try {
      await adminRepository.setCategoryActive(
        adminUser.role,
        adminUser.sellerId,
        category.id,
        active
      );
      showToast({
        type: "success",
        title: active ? "Category activated" : "Category hidden",
        description: `${category.name} is ${active ? "visible" : "hidden"} in the storefront.`,
      });
      await load();
    } catch (toggleError) {
      showToast({
        type: "error",
        title: "Could not update category",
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
      await adminRepository.deleteCategory(
        adminUser.role,
        adminUser.sellerId,
        deleteTarget.id
      );
      showToast({
        type: "success",
        title: "Category deleted",
        description: `${deleteTarget.name} was removed from the storefront.`,
      });
      setDeleteTarget(null);
      await load();
    } catch (deleteError) {
      showToast({
        type: "error",
        title: "Could not delete category",
        description: deleteError instanceof Error ? deleteError.message : "Try again.",
      });
    } finally {
      setIsDeleting(false);
    }
  };

  const persistOrder = async (ordered: CategoryWithCount[]) => {
    setCategories(ordered);
    try {
      await adminRepository.reorderCategories(
        adminUser.role,
        adminUser.sellerId,
        ordered.map((category) => category.id)
      );
    } catch (reorderError) {
      showToast({
        type: "error",
        title: "Could not reorder categories",
        description: reorderError instanceof Error ? reorderError.message : "Try again.",
      });
      await load();
    }
  };

  const moveCategory = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= categories.length) return;
    const next = [...categories];
    const [item] = next.splice(index, 1);
    next.splice(target, 0, item);
    void persistOrder(next);
  };

  const handleDrop = (targetId: string) => {
    if (!dragId || dragId === targetId) {
      setDragId(null);
      return;
    }
    const fromIndex = categories.findIndex((category) => category.id === dragId);
    const toIndex = categories.findIndex((category) => category.id === targetId);
    if (fromIndex === -1 || toIndex === -1) {
      setDragId(null);
      return;
    }
    const next = [...categories];
    const [item] = next.splice(fromIndex, 1);
    next.splice(toIndex, 0, item);
    setDragId(null);
    void persistOrder(next);
  };

  const iconOptions = useMemo(
    () => Object.keys(ICON_OPTIONS).map((name) => ({ value: name, label: name })),
    []
  );

  if (!isAdmin) {
    return (
      <div>
        <AdminPageHeader title="Categories" />
        <AdminOnlyNotice feature="Storefront categories" />
      </div>
    );
  }

  return (
    <div>
      <AdminPageHeader
        title="Categories"
        description="Order, rename and hide the categories shown in the storefront. Changes go live immediately."
        actions={
          <Button variant="primary" size="md" leftIcon={<Plus className="w-4 h-4" />} onClick={openCreate}>
            Add category
          </Button>
        }
      />

      {error ? (
        <AdminErrorState message={error} onRetry={() => void load()} />
      ) : isLoading ? (
        <AdminSkeleton rows={5} />
      ) : categories.length === 0 ? (
        <EmptyState
          icon={<Tag className="w-10 h-10" />}
          title="No categories yet"
          description="Create your first category so sellers can list products."
          actionLabel="Add category"
          onAction={openCreate}
        />
      ) : (
        <>
          <p className="mb-3 text-caption text-text-secondary">
            Drag rows to reorder, or use the arrow buttons. Display order drives the
            storefront category strip.
          </p>
          <div className="space-y-2">
            {categories.map((category, index) => {
              const Icon = ICON_OPTIONS[category.iconName || "Tag"] || Tag;
              return (
                <Card
                  key={category.id}
                  draggable
                  onDragStart={() => setDragId(category.id)}
                  onDragOver={(event) => event.preventDefault()}
                  onDrop={() => handleDrop(category.id)}
                  onDragEnd={() => setDragId(null)}
                  className={cn(
                    "p-3 sm:p-4",
                    dragId === category.id && "opacity-50",
                    !category.isActive && "opacity-70"
                  )}
                >
                  <div className="flex items-center gap-3">
                    <span className="hidden sm:inline-flex text-text-muted cursor-grab active:cursor-grabbing" aria-hidden="true">
                      <GripVertical className="w-5 h-5" />
                    </span>
                    <span
                      className={cn(
                        "inline-flex items-center justify-center w-11 h-11 rounded-xl bg-gradient-to-br shrink-0 text-text-primary",
                        category.colorTheme || "from-amber-100 to-orange-50"
                      )}
                      aria-hidden="true"
                    >
                      <Icon className="w-5 h-5" />
                    </span>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <p className="text-body-sm font-semibold text-text-primary">
                          {category.name}
                        </p>
                        {!category.isActive && <Badge variant="muted" size="sm">Hidden</Badge>}
                        {category.isPopular && <Badge variant="secondary" size="sm">Popular</Badge>}
                      </div>
                      <p className="text-[11px] text-text-muted truncate">
                        /{category.slug} · {category.productCount} product
                        {category.productCount === 1 ? "" : "s"}
                      </p>
                    </div>

                    <div className="flex items-center gap-1 sm:gap-2">
                      <Switch
                        checked={category.isActive}
                        onCheckedChange={(checked) => void toggleActive(category, checked)}
                        disabled={busyId === category.id}
                        aria-label={`${category.isActive ? "Hide" : "Show"} ${category.name}`}
                      />
                      <div className="hidden sm:flex flex-col">
                        <button
                          type="button"
                          onClick={() => moveCategory(index, -1)}
                          disabled={index === 0}
                          aria-label={`Move ${category.name} up`}
                          className="inline-flex items-center justify-center w-7 h-6 rounded text-text-secondary hover:bg-surface-soft disabled:opacity-30"
                        >
                          <ArrowUp className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => moveCategory(index, 1)}
                          disabled={index === categories.length - 1}
                          aria-label={`Move ${category.name} down`}
                          className="inline-flex items-center justify-center w-7 h-6 rounded text-text-secondary hover:bg-surface-soft disabled:opacity-30"
                        >
                          <ArrowDown className="w-3.5 h-3.5" />
                        </button>
                      </div>
                      <button
                        type="button"
                        onClick={() => openEdit(category)}
                        aria-label={`Edit ${category.name}`}
                        className="inline-flex items-center justify-center w-10 h-10 rounded-xl text-text-secondary hover:bg-surface-soft hover:text-primary"
                      >
                        <Pencil className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(category)}
                        disabled={category.productCount > 0}
                        aria-label={`Delete ${category.name}`}
                        title={
                          category.productCount > 0
                            ? "Move or archive products in this category before deleting it."
                            : undefined
                        }
                        className="inline-flex items-center justify-center w-10 h-10 rounded-xl text-text-secondary hover:bg-status-error-subtle hover:text-status-error disabled:opacity-30 disabled:hover:bg-transparent disabled:hover:text-text-secondary"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                </Card>
              );
            })}
          </div>
        </>
      )}

      <Modal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? "Edit category" : "Add category"}
        description="The name, order and visibility appear in the storefront immediately."
      >
        <div className="space-y-4">
          {formError && (
            <div role="alert" className="flex items-start gap-2 rounded-xl bg-status-error-subtle border border-status-error/30 p-3 text-caption text-status-error">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{formError}</span>
            </div>
          )}
          <Input
            label="Name"
            value={form.name}
            onChange={(event) => {
              const name = event.target.value;
              setForm((current) => ({
                ...current,
                name,
                slug: slugTouched ? current.slug : slugify(name),
              }));
            }}
            placeholder="e.g. Handmade Flowers"
            required
          />
          <Input
            label="Slug"
            value={form.slug}
            onChange={(event) => {
              setSlugTouched(true);
              setForm((current) => ({ ...current, slug: event.target.value }));
            }}
            helperText="Used in storefront URLs, e.g. /categories/handmade-flowers."
            required
          />
          <Textarea
            label="Description"
            value={form.description}
            onChange={(event) => setForm((current) => ({ ...current, description: event.target.value }))}
            rows={3}
            placeholder="A short line shown on the category card."
          />
          <div className="grid gap-4 sm:grid-cols-2">
            <Select
              label="Icon"
              options={iconOptions}
              value={form.iconName}
              onChange={(event) => setForm((current) => ({ ...current, iconName: event.target.value }))}
            />
            <Select
              label="Colour theme"
              options={COLOR_OPTIONS}
              value={form.colorTheme}
              onChange={(event) => setForm((current) => ({ ...current, colorTheme: event.target.value }))}
            />
          </div>
          <div className="rounded-xl border border-border bg-surface-soft/40 p-3">
            <ImageUploader
              value={form.image ? [form.image] : []}
              onChange={(images) =>
                setForm((current) => ({ ...current, image: images[0] ?? null }))
              }
              maxImages={1}
              label="Category image"
              uploadFolder={CATEGORY_FOLDER}
              showAlt={false}
              hint="Shown on category tiles. JPG, PNG or WebP, up to 5 MB."
              onPendingUploadsChange={setPendingUploads}
            />
          </div>
          <div className="flex items-center justify-between gap-3 rounded-xl bg-surface-soft px-3 py-2">
            <div>
              <p className="text-body-sm font-medium text-text-primary">Active</p>
              <p className="text-[11px] text-text-muted">Show this category in the storefront</p>
            </div>
            <Switch
              checked={form.isActive}
              onCheckedChange={(checked) => setForm((current) => ({ ...current, isActive: checked }))}
              aria-label="Category active"
            />
          </div>
          <div className="flex items-center justify-between gap-3 rounded-xl bg-surface-soft px-3 py-2">
            <div>
              <p className="text-body-sm font-medium text-text-primary">Popular</p>
              <p className="text-[11px] text-text-muted">Feature in the popular categories strip</p>
            </div>
            <Switch
              checked={form.isPopular}
              onCheckedChange={(checked) => setForm((current) => ({ ...current, isPopular: checked }))}
              aria-label="Category popular"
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
              onClick={() => void saveCategory()}
            >
              {pendingUploads > 0
                ? "Uploading image…"
                : editing
                  ? "Save changes"
                  : "Add category"}
            </Button>
          </div>
        </div>
      </Modal>

      <ConfirmDialog
        isOpen={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={confirmDelete}
        title="Delete category?"
        description={
          deleteTarget
            ? `${deleteTarget.name} will be removed from the storefront. This cannot be undone.`
            : undefined
        }
        confirmLabel="Delete category"
        variant="danger"
        isLoading={isDeleting}
      />
    </div>
  );
}
