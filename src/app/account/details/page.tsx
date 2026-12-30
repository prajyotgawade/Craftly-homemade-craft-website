"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, CheckCircle2, Save, Trash2, AlertTriangle } from "lucide-react";
import { AuthGuard } from "@/components/auth/AuthGuard";
import { UserAvatar } from "@/components/auth/UserAvatar";
import { useAuth } from "@/context/AuthContext";
import { Input } from "@/components/ui/Input";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { useToast } from "@/components/ui/Toast";
import { validatePhone } from "@/lib/validation";
import { deleteAccountAction } from "@/lib/actions/accountActions";

function DetailsContent() {
  const { user, updateProfile, signOut } = useAuth();
  const { showToast } = useToast();
  const router = useRouter();

  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [nameError, setNameError] = useState<string | null>(null);
  const [phoneError, setPhoneError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [isDeleteOpen, setIsDeleteOpen] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);

  useEffect(() => {
    if (user) {
      setName(user.name || "");
      setPhone(user.phone || "");
    }
  }, [user]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    let hasError = false;

    if (!name.trim() || name.trim().length < 2) {
      setNameError("Please enter your full name (at least 2 letters).");
      hasError = true;
    } else {
      setNameError(null);
    }

    if (phone.trim()) {
      const phoneRes = validatePhone(phone);
      if (!phoneRes.isValid) {
        setPhoneError(phoneRes.error || "Invalid mobile number.");
        hasError = true;
      } else {
        setPhoneError(null);
      }
    } else {
      setPhoneError(null);
    }

    if (hasError) return;

    setIsSaving(true);
    try {
      await updateProfile({
        name: name.trim(),
        phone: phone.trim() ? validatePhone(phone).cleanPhone : undefined,
      });

      showToast({
        type: "success",
        title: "Profile Updated",
        description: "Your account details have been saved successfully.",
      });
    } catch {
      showToast({
        type: "error",
        title: "Update Failed",
        description: "Could not save your profile changes. Please try again.",
      });
    } finally {
      setIsSaving(false);
    }
  };

  const handleDeleteAccount = async () => {
    setIsDeleting(true);
    try {
      const result = await deleteAccountAction();
      if (!result.ok) {
        showToast({
          type: "error",
          title:
            result.code === "ORDERS_IN_PROGRESS"
              ? "Orders in progress"
              : "Deletion failed",
          description: result.message,
        });
        setIsDeleteOpen(false);
        return;
      }
      await signOut();
      setIsDeleteOpen(false);
      showToast({
        type: "info",
        title: "Account deleted",
        description: "Your account and personal data have been removed.",
      });
      router.replace("/");
    } catch {
      showToast({
        type: "error",
        title: "Deletion failed",
        description: "We could not delete your account. Please try again.",
      });
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <div className="space-y-6 py-2">
      {/* Header & Back Link */}
      <div>
        <Link
          href="/account"
          className="inline-flex items-center gap-1.5 min-h-[44px] text-caption font-medium text-text-secondary hover:text-text-primary transition-colors mb-1"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back to Account</span>
        </Link>

        <div>
          <h1 className="text-display-sm font-bold text-text-primary">
            Account Details
          </h1>
          <p className="text-caption text-text-secondary">
            Manage your personal information and contact preferences
          </p>
        </div>
      </div>

      <div className="max-w-xl">
        <form
          onSubmit={handleSubmit}
          className="bg-surface rounded-3xl border border-border/80 shadow-soft-sm p-6 space-y-5"
        >
          {/* Identity Header */}
          <div className="flex items-center gap-4 pb-4 border-b border-border/60">
            <UserAvatar user={user ? { ...user, name: name || user.name } : null} size="lg" />
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2">
                <h3 className="font-semibold text-text-primary text-body truncate">
                  {name || "Customer Profile"}
                </h3>
                <Badge variant="success" size="sm">
                  Active Patron
                </Badge>
              </div>
              <p className="text-caption text-text-muted mt-0.5 truncate">
                Member since {user?.createdAt ? new Date(user.createdAt).getFullYear() : "2026"}
              </p>
            </div>
          </div>

          {/* Full Name */}
          <Input
            label="Full Name *"
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              if (nameError) setNameError(null);
            }}
            error={nameError || undefined}
            placeholder="e.g. Aditi Sharma"
            autoComplete="name"
          />

          {/* Email Address (Read-only Google Account) */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label
                htmlFor="account-email"
                className="block text-caption font-semibold text-text-primary"
              >
                Email Address
              </label>
              <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-status-success">
                <CheckCircle2 className="w-3.5 h-3.5" />
                Verified via Google
              </span>
            </div>
            <div className="relative">
              <input
                id="account-email"
                type="email"
                value={user?.email || ""}
                readOnly
                disabled
                autoComplete="email"
                className="w-full h-11 px-3.5 bg-surface-soft/80 text-text-muted border border-border rounded-xl text-body-sm cursor-not-allowed select-none"
              />
            </div>
            <p className="text-[12px] text-text-muted">
              Primary email address synced with your Google account.
            </p>
          </div>

          {/* Phone Number */}
          <Input
            label="10-digit Mobile Number"
            value={phone}
            inputMode="numeric"
            maxLength={10}
            onChange={(e) => {
              setPhone(e.target.value.replace(/\D/g, ""));
              if (phoneError) setPhoneError(null);
            }}
            error={phoneError || undefined}
            placeholder="e.g. 9876543210"
            helperText="Used for express delivery dispatch and courier tracking SMS"
            autoComplete="tel"
          />

          {/* Save Button */}
          <div className="pt-2">
            <Button
              type="submit"
              variant="primary"
              size="md"
              fullWidth
              isLoading={isSaving}
              leftIcon={<Save className="w-4 h-4" />}
            >
              Save Profile Changes
            </Button>
          </div>
        </form>

        {/* Danger zone: delete account (Phase 8F) */}
        <section
          aria-labelledby="delete-account-heading"
          className="mt-6 bg-surface rounded-3xl border border-status-error/30 shadow-soft-sm p-6 space-y-3"
        >
          <div className="flex items-center gap-2.5">
            <AlertTriangle
              className="w-5 h-5 text-status-error"
              aria-hidden="true"
            />
            <h2
              id="delete-account-heading"
              className="text-h4 font-bold text-text-primary"
            >
              Delete my account
            </h2>
          </div>
          <p className="text-body-sm text-text-secondary leading-relaxed">
            Permanently removes your profile, addresses, cart, wishlist and
            notifications. Past orders are kept with your personal details
            removed, because accounting rules require order records to be
            retained. Orders in progress must be completed or cancelled first.
          </p>
          <Button
            type="button"
            variant="secondary"
            size="md"
            leftIcon={<Trash2 className="w-4 h-4" />}
            className="text-status-error border-status-error/40 hover:bg-status-error-subtle"
            onClick={() => setIsDeleteOpen(true)}
          >
            Delete my account
          </Button>
        </section>
      </div>

      <ConfirmDialog
        isOpen={isDeleteOpen}
        onClose={() => setIsDeleteOpen(false)}
        onConfirm={handleDeleteAccount}
        title="Delete your Craftly account?"
        description="This cannot be undone. Your profile, addresses, cart, wishlist and notifications will be removed, and your name will be stripped from past orders. Orders that are still in progress must be finished first."
        confirmLabel="Delete Account"
        cancelLabel="Keep My Account"
        variant="danger"
        isLoading={isDeleting}
      />
    </div>
  );
}

export default function AccountDetailsPage() {
  return (
    <AuthGuard>
      <DetailsContent />
    </AuthGuard>
  );
}

