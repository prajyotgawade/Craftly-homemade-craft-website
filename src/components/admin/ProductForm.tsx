"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Plus, Trash2, Save, AlertCircle } from "lucide-react";
import type { AdminSeller, CategoryWithCount } from "@/types/admin";
import type { ImageAsset, Product } from "@/types";
import { useAdminUser } from "@/components/admin/AdminLayout";
import { adminRepository, AdminValidationError, type AdminProductInput } from "@/lib/repositories/adminRepositories";
import { categoryRepository } from "@/lib/repositories/categoryRepository";
import { imageStorageService } from "@/lib/admin/imageStorage";
import { validateProductPricing, validateSlugFormat, DEFAULT_LOW_STOCK_THRESHOLD } from "@/lib/admin/productValidation";
import { MAX_PRODUCT_IMAGES } from "@/lib/images";
import { slugify } from "@/lib/repositories/mockStore";
import { useToast } from "@/components/ui/Toast";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Textarea } from "@/components/ui/Textarea";
import { Select } from "@/components/ui/Select";
import { Switch } from "@/components/ui/Switch";
import { Card } from "@/components/ui/Card";
import { Skeleton } from "@/components/ui/Skeleton";
import { ImageUploader } from "@/components/admin/ImageUploader";
import { formatINR } from "@/lib/utils";

interface SpecRow {
  label: string;
  value: string;
}

interface FormState {
  title: string;
  slug: string;
  description: string;
  categoryId: string;
  sellerId: string;
  price: string;
  mrp: string;
  stock: string;
  lowStockThreshold: string;
  images: ImageAsset[];
  highlights: string[];
  specifications: SpecRow[];
  /** Shipping profile (Phase 8E): grams + box size in cm. */
  weightGrams: string;
  lengthCm: string;
  widthCm: string;
  heightCm: string;
  isNew: boolean;
  isBestseller: boolean;
  isFeatured: boolean;
  isActive: boolean;
}

function productToForm(product?: Product): FormState {
  return {
    title: product?.title || "",
    slug: product?.slug || "",
    description: product?.description || "",
    categoryId: product?.categoryId || "",
    sellerId: product?.sellerId || "",
    price: product ? String(product.price) : "",
    mrp: product ? String(product.mrp) : "",
    stock: product ? String(product.stock) : "0",
    lowStockThreshold: String(product?.lowStockThreshold ?? DEFAULT_LOW_STOCK_THRESHOLD),
    images: product?.images || [],
    highlights: product?.highlights?.length ? product.highlights : [""],
    specifications: product?.specifications?.length
      ? product.specifications.map((spec) => ({ ...spec }))
      : [{ label: "", value: "" }],
    weightGrams: String(product?.weightGrams ?? 300),
    lengthCm: String(product?.lengthCm ?? 15),
    widthCm: String(product?.widthCm ?? 12),
    heightCm: String(product?.heightCm ?? 8),
    isNew: Boolean(product?.isNew),
    isBestseller: Boolean(product?.isBestseller),
    isFeatured: Boolean(product?.isFeatured),
    isActive: product ? product.isActive !== false : true,
  };
}

export interface ProductFormProps {
  mode: "create" | "edit";
  product?: Product;
}

export const ProductForm: React.FC<ProductFormProps> = ({ mode, product }) => {
  const adminUser = useAdminUser();
  const router = useRouter();
  const { showToast } = useToast();

  const [form, setForm] = useState<FormState>(() => productToForm(product));
  const [categories, setCategories] = useState<CategoryWithCount[]>([]);
  const [sellers, setSellers] = useState<AdminSeller[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [slugTouched, setSlugTouched] = useState(Boolean(product?.slug));
  const [pendingUploads, setPendingUploads] = useState(0);
  const initialSnapshot = useRef(JSON.stringify(productToForm(product)));
  // Images the product already has in storage; anything missing from the
  // saved list is deleted (fire-and-forget) after a successful save only.
  const initialImagesRef = useRef<ImageAsset[]>(
    mode === "edit" ? product?.images ?? [] : []
  );

  const isSeller = adminUser.role === "seller";

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const [categoryList, sellerList] = await Promise.all([
          isSeller
            ? categoryRepository.getAll().then((items) =>
                items.map((category) => ({ ...category, productCount: 0 }))
              )
            : adminRepository.listCategories(adminUser.role),
          isSeller
            ? Promise.resolve([] as AdminSeller[])
            : adminRepository.listSellerAccounts(adminUser.role),
        ]);
        if (cancelled) return;
        setCategories(categoryList);
        setSellers(sellerList);
        setForm((current) => ({
          ...current,
          sellerId: isSeller ? adminUser.sellerId || "" : current.sellerId || sellerList[0]?.sellerId || "",
          categoryId: current.categoryId || categoryList[0]?.id || "",
        }));
        initialSnapshot.current = JSON.stringify({
          ...productToForm(product),
          sellerId: isSeller ? adminUser.sellerId || "" : product?.sellerId || sellerList[0]?.sellerId || "",
          categoryId: product?.categoryId || categoryList[0]?.id || "",
        });
      } catch (loadError) {
        if (!cancelled) {
          setError(loadError instanceof Error ? loadError.message : "Could not load the form.");
        }
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    }
    load();
    return () => {
      cancelled = true;
    };
  }, [adminUser.role, adminUser.sellerId, isSeller, product]);

  const dirty = useMemo(
    () => JSON.stringify(form) !== initialSnapshot.current,
    [form]
  );

  useEffect(() => {
    if (!dirty) return;
    const handler = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [dirty]);

  const pricing = useMemo(() => {
    const price = Number(form.price);
    const mrp = Number(form.mrp);
    return validateProductPricing(price, mrp);
  }, [form.price, form.mrp]);

  const setField = <K extends keyof FormState>(key: K, value: FormState[K]) => {
    setForm((current) => ({ ...current, [key]: value }));
    setFieldErrors((current) => ({ ...current, [key]: "" }));
    setError(null);
  };

  const handleTitleChange = (value: string) => {
    setForm((current) => ({
      ...current,
      title: value,
      slug: slugTouched ? current.slug : slugify(value),
    }));
    setFieldErrors((current) => ({ ...current, title: "", slug: "" }));
  };

  const validate = (): boolean => {
    const errors: Record<string, string> = {};
    if (form.title.trim().length < 3) errors.title = "Enter a product title.";
    const slugError = validateSlugFormat(form.slug);
    if (slugError) errors.slug = slugError;
    if (!form.categoryId) errors.categoryId = "Choose a category.";
    if (!form.sellerId) errors.sellerId = "Choose a seller.";
    if (form.description.trim().length < 20) {
      errors.description = "Write at least 20 characters describing the product.";
    }
    if (!pricing.valid) errors.price = pricing.error || "Check the pricing.";
    if (!form.images.length) errors.images = "Add at least one product image.";
    if (form.images.length > MAX_PRODUCT_IMAGES) {
      errors.images = `You can add up to ${MAX_PRODUCT_IMAGES} images.`;
    }
    if (pendingUploads > 0) {
      errors.images = "Wait for the image uploads to finish before saving.";
    }
    if (Number(form.stock) < 0 || Number.isNaN(Number(form.stock))) {
      errors.stock = "Stock must be zero or more.";
    }
    if (Number(form.lowStockThreshold) < 0 || Number.isNaN(Number(form.lowStockThreshold))) {
      errors.lowStockThreshold = "Threshold must be zero or more.";
    }
    const shippingFields: Array<keyof FormState> = [
      "weightGrams",
      "lengthCm",
      "widthCm",
      "heightCm",
    ];
    for (const key of shippingFields) {
      const value = Number(form[key]);
      if (!Number.isFinite(value) || value <= 0) {
        errors[key] = "Enter a number greater than zero.";
      }
    }
    setFieldErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const buildInput = (): AdminProductInput => ({
    title: form.title,
    slug: form.slug,
    description: form.description,
    categoryId: form.categoryId,
    sellerId: form.sellerId,
    price: Number(form.price),
    mrp: Number(form.mrp),
    stock: Number(form.stock),
    lowStockThreshold: Number(form.lowStockThreshold),
    images: form.images,
    highlights: form.highlights.map((item) => item.trim()).filter(Boolean),
    specifications: form.specifications
      .map((spec) => ({ label: spec.label.trim(), value: spec.value.trim() }))
      .filter((spec) => spec.label && spec.value),
    weightGrams: Number(form.weightGrams),
    lengthCm: Number(form.lengthCm),
    widthCm: Number(form.widthCm),
    heightCm: Number(form.heightCm),
    isNew: form.isNew,
    isBestseller: isSeller ? false : form.isBestseller,
    isFeatured: form.isFeatured,
    isActive: form.isActive,
  });

  const save = async (addAnother: boolean) => {
    if (pendingUploads > 0) {
      setError("Wait for the image uploads to finish before saving.");
      return;
    }
    if (!validate()) {
      setError("Please fix the highlighted fields.");
      return;
    }
    setIsSaving(true);
    setError(null);
    try {
      const savedImages = form.images;
      await adminRepository.saveProduct(
        adminUser.role,
        adminUser.sellerId,
        buildInput(),
        product?.id
      );

      // Remove images the user dropped from the list. Runs only after a
      // successful save and never blocks the user: failures are logged by
      // the server action and retried there.
      const removed = initialImagesRef.current.filter(
        (before) => !savedImages.some((after) => after.url === before.url)
      );
      if (removed.length) {
        void Promise.allSettled(
          removed.map((asset) =>
            imageStorageService
              .delete({ url: asset.url, fileId: asset.fileId ?? null })
              .catch(() => undefined)
          )
        );
      }
      initialImagesRef.current = [];

      showToast({
        type: "success",
        title: mode === "create" ? "Product created" : "Product updated",
        description: `${form.title.trim()} is saved.`,
      });
      initialSnapshot.current = JSON.stringify(form);

      if (addAnother) {
        const next = productToForm();
        next.categoryId = form.categoryId;
        next.sellerId = form.sellerId;
        setForm(next);
        setSlugTouched(false);
        initialSnapshot.current = JSON.stringify(next);
        window.scrollTo({ top: 0, behavior: "smooth" });
      } else {
        router.push("/admin/products");
      }
    } catch (saveError) {
      setError(
        saveError instanceof AdminValidationError || saveError instanceof Error
          ? saveError.message
          : "Could not save the product."
      );
    } finally {
      setIsSaving(false);
    }
  };

  const handleCancel = () => {
    if (dirty && !window.confirm("Discard unsaved changes?")) return;
    router.push("/admin/products");
  };

  if (isLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-10 w-48" />
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-96 w-full" />
      </div>
    );
  }

  const categoryOptions = categories.map((category) => ({
    value: category.id,
    label: category.name,
  }));
  const sellerOptions = sellers.map((seller) => ({
    value: seller.sellerId,
    label: `${seller.displayName}${seller.isActive ? "" : " (inactive)"}`,
  }));

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        void save(false);
      }}
      className="space-y-5"
    >
      {error && (
        <div role="alert" className="flex items-start gap-2 rounded-xl border border-status-error/30 bg-status-error-subtle p-3 text-caption text-status-error">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="space-y-5 min-w-0">
          <Card className="p-5 space-y-4">
            <h3 className="text-h3 font-semibold text-text-primary">Basics</h3>
            <Input
              label="Product title"
              value={form.title}
              onChange={(event) => handleTitleChange(event.target.value)}
              error={fieldErrors.title}
              placeholder="e.g. Hand-poured Rose Soy Candle"
              required
            />
            <Input
              label="URL slug"
              value={form.slug}
              onChange={(event) => {
                setSlugTouched(true);
                setField("slug", event.target.value.toLowerCase().replace(/\s+/g, "-"));
              }}
              error={fieldErrors.slug}
              helperText="Used in the storefront URL. Lowercase letters, numbers and hyphens."
              required
            />
            <Textarea
              label="Description"
              value={form.description}
              onChange={(event) => setField("description", event.target.value)}
              error={fieldErrors.description}
              rows={5}
              placeholder="Materials, process, size and what makes this piece special…"
              required
            />
            {categories.length === 0 && (
              <div
                role="status"
                className="rounded-xl border border-status-warning/40 bg-status-warning-subtle px-3.5 py-2.5 text-caption text-text-primary"
              >
                {isSeller ? (
                  <span>
                    No active categories exist yet. Ask the store administrator to create a category before publishing products.
                  </span>
                ) : (
                  <span>
                    No categories exist yet.{" "}
                    <Link
                      href="/admin/categories"
                      className="font-semibold text-primary underline underline-offset-2"
                    >
                      Create a category first
                    </Link>{" "}
                    so products can be organized on the storefront.
                  </span>
                )}
              </div>
            )}
            <div className="grid gap-4 sm:grid-cols-2">
              <Select
                label="Category"
                options={categoryOptions}
                value={form.categoryId}
                onChange={(event) => setField("categoryId", event.target.value)}
                error={fieldErrors.categoryId}
                placeholder={categories.length === 0 ? "No categories available" : undefined}
                required
              />
              {isSeller ? (
                <Input
                  label="Seller"
                  value={adminUser.displayName || adminUser.name}
                  disabled
                  helperText="Sellers can only create products for their own studio."
                />
              ) : (
                <Select
                  label="Seller"
                  options={sellerOptions}
                  value={form.sellerId}
                  onChange={(event) => setField("sellerId", event.target.value)}
                  error={fieldErrors.sellerId}
                  required
                />
              )}
            </div>
          </Card>

          <Card className="p-5 space-y-4">
            <h3 className="text-h3 font-semibold text-text-primary">Pricing & inventory</h3>
            <div className="grid gap-4 sm:grid-cols-2">
              <Input
                label="Selling price (₹)"
                type="number"
                min={1}
                step={1}
                value={form.price}
                onChange={(event) => setField("price", event.target.value)}
                error={fieldErrors.price}
                required
              />
              <Input
                label="MRP (₹)"
                type="number"
                min={1}
                step={1}
                value={form.mrp}
                onChange={(event) => setField("mrp", event.target.value)}
                error={fieldErrors.mrp}
                required
              />
            </div>
            <div className="flex items-center justify-between rounded-xl bg-surface-soft px-3 py-2 text-caption">
              <span className="text-text-secondary">Storefront discount</span>
              <span className="font-semibold text-primary">
                {pricing.valid ? `${pricing.discountPercent}% off` : "—"}
              </span>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <Input
                label="Stock quantity"
                type="number"
                min={0}
                step={1}
                value={form.stock}
                onChange={(event) => setField("stock", event.target.value)}
                error={fieldErrors.stock}
                required
              />
              <Input
                label="Low-stock threshold"
                type="number"
                min={0}
                step={1}
                value={form.lowStockThreshold}
                onChange={(event) => setField("lowStockThreshold", event.target.value)}
                error={fieldErrors.lowStockThreshold}
                helperText="Dashboard warns at or below this stock level."
              />
            </div>
          </Card>

          <Card className="p-5 space-y-4">
            <h3 className="text-h3 font-semibold text-text-primary">Highlights</h3>
            <p className="text-caption text-text-secondary">
              Short bullets shown on the product page (materials, craft technique, care).
            </p>
            <div className="space-y-2">
              {form.highlights.map((highlight, index) => (
                <div key={index} className="flex items-center gap-2">
                  <Input
                    aria-label={`Highlight ${index + 1}`}
                    value={highlight}
                    onChange={(event) => {
                      const next = [...form.highlights];
                      next[index] = event.target.value;
                      setField("highlights", next);
                    }}
                    placeholder="e.g. 100% natural soy wax"
                  />
                  <button
                    type="button"
                    aria-label={`Remove highlight ${index + 1}`}
                    onClick={() =>
                      setField(
                        "highlights",
                        form.highlights.filter((_, i) => i !== index)
                      )
                    }
                    className="inline-flex items-center justify-center w-11 h-11 shrink-0 rounded-xl text-text-secondary hover:bg-status-error-subtle hover:text-status-error"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              leftIcon={<Plus className="w-4 h-4" />}
              onClick={() => setField("highlights", [...form.highlights, ""])}
            >
              Add highlight
            </Button>
          </Card>

          <Card className="p-5 space-y-4">
            <h3 className="text-h3 font-semibold text-text-primary">Specifications</h3>
            <div className="space-y-2">
              {form.specifications.map((spec, index) => (
                <div key={index} className="grid grid-cols-[1fr_1fr_auto] gap-2 items-start">
                  <Input
                    aria-label={`Specification label ${index + 1}`}
                    placeholder="Label (e.g. Material)"
                    value={spec.label}
                    onChange={(event) => {
                      const next = [...form.specifications];
                      next[index] = { ...next[index], label: event.target.value };
                      setField("specifications", next);
                    }}
                  />
                  <Input
                    aria-label={`Specification value ${index + 1}`}
                    placeholder="Value (e.g. Brass)"
                    value={spec.value}
                    onChange={(event) => {
                      const next = [...form.specifications];
                      next[index] = { ...next[index], value: event.target.value };
                      setField("specifications", next);
                    }}
                  />
                  <button
                    type="button"
                    aria-label={`Remove specification ${index + 1}`}
                    onClick={() =>
                      setField(
                        "specifications",
                        form.specifications.filter((_, i) => i !== index)
                      )
                    }
                    className="inline-flex items-center justify-center w-11 h-11 rounded-xl text-text-secondary hover:bg-status-error-subtle hover:text-status-error"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              leftIcon={<Plus className="w-4 h-4" />}
              onClick={() =>
                setField("specifications", [
                  ...form.specifications,
                  { label: "", value: "" },
                ])
              }
            >
              Add specification
            </Button>
          </Card>

          <Card className="p-5 space-y-4">
            <h3 className="text-h3 font-semibold text-text-primary">Shipping</h3>
            <p className="text-body-sm text-text-muted">
              Used to calculate courier rates and print labels. Weight is per
              unit in grams; the box size is the packed dimensions in cm.
            </p>
            <div className="grid gap-4 sm:grid-cols-2">
              <Input
                label="Weight per unit (g)"
                type="number"
                min={1}
                step={1}
                value={form.weightGrams}
                onChange={(event) => setField("weightGrams", event.target.value)}
                error={fieldErrors.weightGrams}
                helperText="Default 300 g."
              />
              <Input
                label="Length (cm)"
                type="number"
                min={1}
                step={1}
                value={form.lengthCm}
                onChange={(event) => setField("lengthCm", event.target.value)}
                error={fieldErrors.lengthCm}
                helperText="Default 15 cm."
              />
              <Input
                label="Width (cm)"
                type="number"
                min={1}
                step={1}
                value={form.widthCm}
                onChange={(event) => setField("widthCm", event.target.value)}
                error={fieldErrors.widthCm}
                helperText="Default 12 cm."
              />
              <Input
                label="Height (cm)"
                type="number"
                min={1}
                step={1}
                value={form.heightCm}
                onChange={(event) => setField("heightCm", event.target.value)}
                error={fieldErrors.heightCm}
                helperText="Default 8 cm."
              />
            </div>
          </Card>
        </div>

        <div className="space-y-5">
          <Card className="p-5 space-y-4">
            <ImageUploader
              value={form.images}
              onChange={(images) => setField("images", images)}
              error={fieldErrors.images}
              uploadFolder={
                form.sellerId ? `/craftly/products/${form.sellerId}` : undefined
              }
              onPendingUploadsChange={setPendingUploads}
            />
          </Card>

          <Card className="p-5 space-y-4">
            <h3 className="text-h3 font-semibold text-text-primary">Visibility</h3>
            {[
              { key: "isActive" as const, label: "Active", hint: "Visible in the storefront" },
              { key: "isNew" as const, label: "New arrival", hint: "Show in New Arrivals" },
              ...(!isSeller
                ? [{ key: "isBestseller" as const, label: "Bestseller", hint: "Show in Most Loved" }]
                : []),
              { key: "isFeatured" as const, label: "Featured", hint: "Highlight on the home page" },
            ].map((toggle) => (
              <div key={toggle.key} className="flex items-center justify-between gap-3">
                <div>
                  <p className="text-body-sm font-medium text-text-primary">{toggle.label}</p>
                  <p className="text-[11px] text-text-muted">{toggle.hint}</p>
                </div>
                <Switch
                  checked={form[toggle.key]}
                  onCheckedChange={(checked) => setField(toggle.key, checked)}
                  aria-label={toggle.label}
                />
              </div>
            ))}
          </Card>

          <Card className="p-5">
            <p className="text-caption text-text-secondary">Preview</p>
            <p className="mt-1 text-body-sm font-semibold text-text-primary">
              {form.title || "Untitled product"}
            </p>
            <p className="text-h3 font-bold text-primary mt-1">
              {form.price ? formatINR(Number(form.price)) : "₹—"}
              {form.mrp && Number(form.mrp) > Number(form.price) && (
                <span className="ml-2 text-caption text-text-muted line-through font-normal">
                  {formatINR(Number(form.mrp))}
                </span>
              )}
            </p>
            {pricing.valid && pricing.discountPercent > 0 && (
              <p className="text-caption font-semibold text-status-success mt-0.5">
                {pricing.discountPercent}% off
              </p>
            )}
          </Card>
        </div>
      </div>

      <div className="sticky bottom-0 z-10 -mx-4 sm:-mx-6 lg:-mx-8 px-4 sm:px-6 lg:px-8 py-3 bg-surface/95 backdrop-blur border-t border-border">
        <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2">
          <Button type="button" variant="outline" size="md" onClick={handleCancel} disabled={isSaving}>
            Cancel
          </Button>
          {mode === "create" && (
            <Button
              type="button"
              variant="secondary"
              size="md"
              onClick={() => void save(true)}
              disabled={isSaving || pendingUploads > 0}
            >
              Save & add another
            </Button>
          )}
          <Button
            type="submit"
            variant="primary"
            size="md"
            isLoading={isSaving}
            disabled={pendingUploads > 0}
            leftIcon={<Save className="w-4 h-4" />}
          >
            {pendingUploads > 0
              ? `Uploading ${pendingUploads} image${pendingUploads === 1 ? "" : "s"}…`
              : mode === "create"
                ? "Create product"
                : "Save changes"}
          </Button>
        </div>
      </div>
    </form>
  );
};
