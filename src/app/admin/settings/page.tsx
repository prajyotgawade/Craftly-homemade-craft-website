"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  Megaphone,
  Truck,
  Percent,
  LifeBuoy,
  Save,
  RotateCcw,
  AlertCircle,
  Info,
  Lock,
} from "lucide-react";
import type { AdminSettings } from "@/types/admin";
import { useAdminUser } from "@/components/admin/AdminLayout";
import {
  adminRepository,
  AdminValidationError,
} from "@/lib/repositories/adminRepositories";
import {
  AdminErrorState,
  AdminOnlyNotice,
  AdminPageHeader,
  AdminSkeleton,
} from "@/components/admin/AdminUI";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Textarea } from "@/components/ui/Textarea";
import { Switch } from "@/components/ui/Switch";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { useToast } from "@/components/ui/Toast";
import { formatINR } from "@/lib/utils";

interface SettingsFormState {
  announcementEnabled: boolean;
  announcementText: string;
  announcementLink: string;
  freeDeliveryThreshold: string;
  flatDeliveryFee: string;
  platformFee: string;
  commissionPercent: string;
  payoutHoldDays: string;
  supportEmail: string;
  supportWhatsAppNumber: string;
}

function toForm(settings: AdminSettings): SettingsFormState {
  return {
    announcementEnabled: settings.announcement.enabled,
    announcementText: settings.announcement.text,
    announcementLink: settings.announcement.link || "",
    freeDeliveryThreshold: String(settings.freeDeliveryThreshold),
    flatDeliveryFee: String(settings.flatDeliveryFee),
    platformFee: String(settings.platformFee),
    commissionPercent: String(Math.round(settings.commissionRate * 100)),
    payoutHoldDays: String(settings.payoutHoldDays),
    supportEmail: settings.supportEmail,
    supportWhatsAppNumber: settings.supportWhatsAppNumber,
  };
}

export default function AdminSettingsPage() {
  const adminUser = useAdminUser();
  const { showToast } = useToast();
  const isAdmin = adminUser.role === "admin";

  const [form, setForm] = useState<SettingsFormState | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [resetOpen, setResetOpen] = useState(false);
  const [isResetting, setIsResetting] = useState(false);

  const load = useCallback(async () => {
    if (!isAdmin) {
      setIsLoading(false);
      return;
    }
    setIsLoading(true);
    setError(null);
    try {
      setForm(toForm(await adminRepository.getSettings(adminUser.role)));
    } catch (loadError) {
      setError(
        loadError instanceof Error ? loadError.message : "Could not load settings."
      );
    } finally {
      setIsLoading(false);
    }
  }, [adminUser.role, isAdmin]);

  useEffect(() => {
    void load();
  }, [load]);

  const setField = <K extends keyof SettingsFormState>(
    key: K,
    value: SettingsFormState[K]
  ) => {
    setForm((current) => (current ? { ...current, [key]: value } : current));
    setFormError(null);
  };

  const save = async () => {
    if (!form) return;
    const commissionPercent = Number(form.commissionPercent);
    if (Number.isNaN(commissionPercent) || commissionPercent < 0 || commissionPercent > 50) {
      setFormError("Commission must be between 0% and 50%.");
      return;
    }
    setIsSaving(true);
    setFormError(null);
    try {
      const settings: AdminSettings = {
        announcement: {
          enabled: form.announcementEnabled,
          text: form.announcementText,
          link: form.announcementLink.trim() || undefined,
        },
        freeDeliveryThreshold: Number(form.freeDeliveryThreshold),
        flatDeliveryFee: Number(form.flatDeliveryFee),
        platformFee: Number(form.platformFee),
        commissionRate: commissionPercent / 100,
        payoutHoldDays: Number(form.payoutHoldDays),
        supportEmail: form.supportEmail,
        supportWhatsAppNumber: form.supportWhatsAppNumber,
      };
      const saved = await adminRepository.updateSettings(
        adminUser.role,
        adminUser.sellerId,
        settings
      );
      setForm(toForm(saved));
      showToast({
        type: "success",
        title: "Settings saved",
        description:
          "Storefront announcement and delivery fees update immediately. Commission applies to new orders only.",
      });
    } catch (saveError) {
      setFormError(
        saveError instanceof AdminValidationError || saveError instanceof Error
          ? saveError.message
          : "Could not save settings."
      );
    } finally {
      setIsSaving(false);
    }
  };

  const reset = async () => {
    setIsResetting(true);
    try {
      const defaults = await adminRepository.resetSettings(adminUser.role);
      setForm(toForm(defaults));
      setResetOpen(false);
      showToast({
        type: "success",
        title: "Defaults restored",
        description: "Store settings are back to the launch configuration.",
      });
    } catch (resetError) {
      showToast({
        type: "error",
        title: "Could not reset settings",
        description: resetError instanceof Error ? resetError.message : "Try again.",
      });
    } finally {
      setIsResetting(false);
    }
  };

  if (!isAdmin) {
    return (
      <div>
        <AdminPageHeader title="Settings" />
        <AdminOnlyNotice feature="Store settings" />
      </div>
    );
  }

  return (
    <div>
      <AdminPageHeader
        title="Store settings"
        description="Control the storefront announcement, delivery fees, commission and support details. Defaults live in the app config; saved values override them."
        actions={
          <Button
            variant="secondary"
            size="sm"
            leftIcon={<RotateCcw className="w-4 h-4" />}
            onClick={() => setResetOpen(true)}
            disabled={isLoading}
          >
            Restore defaults
          </Button>
        }
      />

      {error ? (
        <AdminErrorState message={error} onRetry={() => void load()} />
      ) : isLoading || !form ? (
        <AdminSkeleton rows={6} />
      ) : (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            void save();
          }}
          className="space-y-5 max-w-3xl"
        >
          {formError && (
            <div role="alert" className="flex items-start gap-2 rounded-xl bg-status-error-subtle border border-status-error/30 p-3 text-caption text-status-error">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{formError}</span>
            </div>
          )}

          <Card className="p-5 space-y-4">
            <div className="flex items-center gap-2">
              <Megaphone className="w-5 h-5 text-primary" aria-hidden="true" />
              <h3 className="text-h3 font-semibold text-text-primary">Announcement bar</h3>
            </div>
            <div className="flex items-center justify-between gap-3 rounded-xl bg-surface-soft px-3 py-2">
              <div>
                <p className="text-body-sm font-medium text-text-primary">Show announcement</p>
                <p className="text-[11px] text-text-muted">Displayed above the storefront header</p>
              </div>
              <Switch
                checked={form.announcementEnabled}
                onCheckedChange={(checked) => setField("announcementEnabled", checked)}
                aria-label="Announcement enabled"
              />
            </div>
            <Textarea
              label="Announcement text"
              value={form.announcementText}
              onChange={(event) => setField("announcementText", event.target.value)}
              rows={2}
              placeholder="Free delivery on orders above ₹999 · Handmade in India"
              required
            />
            <Input
              label="Announcement link (optional)"
              value={form.announcementLink}
              onChange={(event) => setField("announcementLink", event.target.value)}
              placeholder="/offers"
              helperText="Makes the announcement bar tappable."
            />
          </Card>

          <Card className="p-5 space-y-4">
            <div className="flex items-center gap-2">
              <Truck className="w-5 h-5 text-primary" aria-hidden="true" />
              <h3 className="text-h3 font-semibold text-text-primary">Delivery & fees</h3>
            </div>
            <div className="grid gap-4 sm:grid-cols-3">
              <Input
                label="Free delivery above (₹)"
                type="number"
                min={0}
                step={1}
                value={form.freeDeliveryThreshold}
                onChange={(event) => setField("freeDeliveryThreshold", event.target.value)}
                helperText={`Currently ${formatINR(Number(form.freeDeliveryThreshold) || 0)}`}
                required
              />
              <Input
                label="Flat delivery fee (₹)"
                type="number"
                min={0}
                step={1}
                value={form.flatDeliveryFee}
                onChange={(event) => setField("flatDeliveryFee", event.target.value)}
                required
              />
              <Input
                label="Platform fee (₹)"
                type="number"
                min={0}
                step={1}
                value={form.platformFee}
                onChange={(event) => setField("platformFee", event.target.value)}
                required
              />
            </div>
            <p className="text-caption text-text-secondary">
              These values apply to new checkouts immediately. Orders already placed keep
              the amounts stored on the order.
            </p>
          </Card>

          <Card className="p-5 space-y-4">
            <div className="flex items-center gap-2">
              <Percent className="w-5 h-5 text-primary" aria-hidden="true" />
              <h3 className="text-h3 font-semibold text-text-primary">Marketplace commission</h3>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <Input
                label="Commission rate (%)"
                type="number"
                min={0}
                max={50}
                step={1}
                value={form.commissionPercent}
                onChange={(event) => setField("commissionPercent", event.target.value)}
                helperText="Applied to new orders only; existing orders keep their stored rate."
                required
              />
              <Input
                label="Payout hold period (days)"
                type="number"
                min={0}
                max={60}
                step={1}
                value={form.payoutHoldDays}
                onChange={(event) => setField("payoutHoldDays", event.target.value)}
                helperText="Days after delivery before earnings become eligible for payout."
                required
              />
            </div>
            <div className="flex items-start gap-2 rounded-xl bg-primary-subtle p-3 text-caption text-primary">
              <Info className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
              <span>
                Commission is deducted at checkout and stored on each order item, so
                changing this rate never rewrites historical earnings.
              </span>
            </div>
          </Card>

          <Card className="p-5 space-y-4">
            <div className="flex items-center gap-2">
              <LifeBuoy className="w-5 h-5 text-primary" aria-hidden="true" />
              <h3 className="text-h3 font-semibold text-text-primary">Support</h3>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <Input
                label="Support email"
                type="email"
                value={form.supportEmail}
                onChange={(event) => setField("supportEmail", event.target.value)}
                placeholder="hello@craftly.in"
                required
              />
              <Input
                label="Support WhatsApp number"
                value={form.supportWhatsAppNumber}
                onChange={(event) => setField("supportWhatsAppNumber", event.target.value)}
                placeholder="+91 98765 43210"
                required
              />
            </div>
          </Card>

          <Card className="p-5">
            <div className="flex items-start gap-2">
              <Lock className="w-4 h-4 text-text-muted shrink-0 mt-0.5" aria-hidden="true" />
              <p className="text-caption text-text-secondary">
                Payment gateway toggles (Razorpay, Cashfree, manual UPI) remain in the
                app configuration code and are not editable in this mock build. Phase 8
                will move them to secure server-side settings.
              </p>
            </div>
          </Card>

          <div className="sticky bottom-0 z-10 -mx-4 sm:-mx-6 lg:-mx-8 px-4 sm:px-6 lg:px-8 py-3 bg-surface/95 backdrop-blur border-t border-border">
            <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 max-w-3xl">
              <Button
                type="button"
                variant="outline"
                size="md"
                onClick={() => void load()}
                disabled={isSaving}
              >
                Discard changes
              </Button>
              <Button
                type="submit"
                variant="primary"
                size="md"
                isLoading={isSaving}
                leftIcon={<Save className="w-4 h-4" />}
              >
                Save settings
              </Button>
            </div>
          </div>
        </form>
      )}

      <ConfirmDialog
        isOpen={resetOpen}
        onClose={() => setResetOpen(false)}
        onConfirm={reset}
        title="Restore default settings?"
        description="Announcement, delivery fees, commission, payout hold and support details will return to the launch defaults."
        confirmLabel="Restore defaults"
        variant="danger"
        isLoading={isResetting}
      />
    </div>
  );
}
