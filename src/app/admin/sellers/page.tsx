"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Plus,
  Pencil,
  Users,
  Search,
  Building2,
  Phone,
  MapPin,
  CreditCard,
  AlertCircle,
} from "lucide-react";
import type { AdminSeller, SellerSummaryRow } from "@/types/admin";
import { useAdminUser } from "@/components/admin/AdminLayout";
import { adminRepository, AdminValidationError, type SellerInput } from "@/lib/repositories/adminRepositories";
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
import { Switch } from "@/components/ui/Switch";
import { Modal } from "@/components/ui/Modal";
import { SearchInput } from "@/components/ui/SearchInput";
import { EmptyState } from "@/components/ui/EmptyState";
import { useToast } from "@/components/ui/Toast";
import { formatINR } from "@/lib/utils";
import { subscribeToDataUpdates } from "@/lib/repositories/mockStore";

interface SellerFormState {
  displayName: string;
  email: string;
  phone: string;
  businessName: string;
  city: string;
  state: string;
  payoutUpiId: string;
  accountNumber: string;
  ifscCode: string;
  beneficiaryName: string;
  bankName: string;
  razorpayLinkedAccountId: string;
  pickupLocationName: string;
  isActive: boolean;
}

const EMPTY_FORM: SellerFormState = {
  displayName: "",
  email: "",
  phone: "",
  businessName: "",
  city: "",
  state: "",
  payoutUpiId: "",
  accountNumber: "",
  ifscCode: "",
  beneficiaryName: "",
  bankName: "",
  razorpayLinkedAccountId: "",
  pickupLocationName: "",
  isActive: true,
};

function toForm(seller: AdminSeller): SellerFormState {
  return {
    displayName: seller.displayName,
    email: seller.email,
    phone: seller.phone || "",
    businessName: seller.businessName || "",
    city: seller.city || "",
    state: seller.state || "",
    payoutUpiId: seller.payoutUpiId || "",
    accountNumber: seller.payoutBankDetails?.accountNumber || "",
    ifscCode: seller.payoutBankDetails?.ifscCode || "",
    beneficiaryName: seller.payoutBankDetails?.beneficiaryName || "",
    bankName: seller.payoutBankDetails?.bankName || "",
    razorpayLinkedAccountId: seller.razorpayLinkedAccountId || "",
    pickupLocationName: seller.pickupLocationName || "",
    isActive: seller.isActive,
  };
}

function toInput(form: SellerFormState): SellerInput {
  const hasBank = Boolean(form.accountNumber.trim() || form.ifscCode.trim() || form.beneficiaryName.trim());
  return {
    displayName: form.displayName,
    email: form.email,
    phone: form.phone,
    businessName: form.businessName,
    city: form.city,
    state: form.state,
    payoutUpiId: form.payoutUpiId,
    payoutBankDetails: hasBank
      ? {
          accountNumber: form.accountNumber.trim(),
          ifscCode: form.ifscCode.trim().toUpperCase(),
          beneficiaryName: form.beneficiaryName.trim(),
          bankName: form.bankName.trim() || undefined,
        }
      : undefined,
    razorpayLinkedAccountId: form.razorpayLinkedAccountId.trim(),
    pickupLocationName: form.pickupLocationName.trim(),
    isActive: form.isActive,
  };
}

export default function AdminSellersPage() {
  const adminUser = useAdminUser();
  const { showToast } = useToast();
  const isAdmin = adminUser.role === "admin";

  const [accounts, setAccounts] = useState<AdminSeller[]>([]);
  const [summaries, setSummaries] = useState<SellerSummaryRow[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<AdminSeller | null>(null);
  const [form, setForm] = useState<SellerFormState>(EMPTY_FORM);
  const [formError, setFormError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!isAdmin) {
      setIsLoading(false);
      return;
    }
    setIsLoading(true);
    setError(null);
    try {
      const [accountList, summaryList] = await Promise.all([
        adminRepository.listSellerAccounts(adminUser.role),
        adminRepository.listSellers(adminUser.role),
      ]);
      setAccounts(accountList);
      setSummaries(summaryList);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Could not load sellers.");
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
      if (!scope || scope === "sellers" || scope === "orders" || scope === "products") {
        void load();
      }
    });
    return unsubscribe;
  }, [isAdmin, load]);

  const summaryMap = useMemo(
    () => new Map(summaries.map((summary) => [summary.sellerId, summary])),
    [summaries]
  );

  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase();
    if (!query) return accounts;
    return accounts.filter(
      (seller) =>
        seller.displayName.toLowerCase().includes(query) ||
        seller.email.toLowerCase().includes(query) ||
        (seller.businessName || "").toLowerCase().includes(query) ||
        (seller.city || "").toLowerCase().includes(query)
    );
  }, [accounts, search]);

  const openCreate = () => {
    setEditing(null);
    setForm(EMPTY_FORM);
    setFormError(null);
    setModalOpen(true);
  };

  const openEdit = (seller: AdminSeller) => {
    setEditing(seller);
    setForm(toForm(seller));
    setFormError(null);
    setModalOpen(true);
  };

  const saveSeller = async () => {
    if (!form.displayName.trim() || !form.email.trim()) {
      setFormError("Name and email are required.");
      return;
    }
    if (form.accountNumber.trim() && (!form.ifscCode.trim() || !form.beneficiaryName.trim())) {
      setFormError("Bank account needs an IFSC code and beneficiary name.");
      return;
    }
    setIsSaving(true);
    setFormError(null);
    try {
      await adminRepository.saveSeller(
        adminUser.role,
        adminUser.sellerId,
        toInput(form),
        editing?.sellerId
      );
      showToast({
        type: "success",
        title: editing ? "Seller updated" : "Seller added",
        description: `${form.displayName.trim()} is saved.`,
      });
      setModalOpen(false);
      await load();
    } catch (saveError) {
      setFormError(
        saveError instanceof AdminValidationError || saveError instanceof Error
          ? saveError.message
          : "Could not save the seller."
      );
    } finally {
      setIsSaving(false);
    }
  };

  const toggleActive = async (seller: AdminSeller, active: boolean) => {
    setBusyId(seller.sellerId);
    try {
      await adminRepository.saveSeller(
        adminUser.role,
        adminUser.sellerId,
        { ...toInput(toForm(seller)), isActive: active },
        seller.sellerId
      );
      showToast({
        type: "success",
        title: active ? "Seller activated" : "Seller deactivated",
        description: active
          ? `${seller.displayName} can access their studio again.`
          : `${seller.displayName} can no longer sign in to the seller panel.`,
      });
      await load();
    } catch (toggleError) {
      showToast({
        type: "error",
        title: "Could not update seller",
        description: toggleError instanceof Error ? toggleError.message : "Try again.",
      });
    } finally {
      setBusyId(null);
    }
  };

  if (!isAdmin) {
    return (
      <div>
        <AdminPageHeader title="Sellers" />
        <AdminOnlyNotice feature="Seller accounts" />
      </div>
    );
  }

  return (
    <div>
      <AdminPageHeader
        title="Sellers"
        description="Manage artisan accounts, contact details, payout information and access."
        actions={
          <Button variant="primary" size="md" leftIcon={<Plus className="w-4 h-4" />} onClick={openCreate}>
            Add seller
          </Button>
        }
      />

      <Card className="p-4 mb-4">
        <SearchInput
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          onClear={() => setSearch("")}
          placeholder="Search by name, email, business or city…"
          aria-label="Search sellers"
        />
      </Card>

      {error ? (
        <AdminErrorState message={error} onRetry={() => void load()} />
      ) : isLoading ? (
        <AdminSkeleton rows={5} />
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={<Users className="w-10 h-10" />}
          title={search ? "No sellers match your search" : "No sellers yet"}
          description={
            search
              ? "Try a different name, email or city."
              : "Add your first seller account to start onboarding artisans."
          }
          actionLabel={search ? "Clear search" : "Add seller"}
          onAction={search ? () => setSearch("") : openCreate}
        />
      ) : (
        <div className="space-y-3">
          {filtered.map((seller) => {
            const summary = summaryMap.get(seller.sellerId);
            return (
              <Card key={seller.sellerId} className="p-4">
                <div className="flex flex-col lg:flex-row lg:items-center gap-4">
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <p className="text-body font-semibold text-text-primary">{seller.displayName}</p>
                      {seller.isActive ? (
                        <Badge variant="success" size="sm">Active</Badge>
                      ) : (
                        <Badge variant="muted" size="sm">Inactive</Badge>
                      )}
                    </div>
                    <p className="text-caption text-text-secondary">{seller.email}</p>
                    <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-text-muted">
                      {seller.businessName && (
                        <span className="inline-flex items-center gap-1">
                          <Building2 className="w-3.5 h-3.5" aria-hidden="true" />
                          {seller.businessName}
                        </span>
                      )}
                      {seller.phone && (
                        <span className="inline-flex items-center gap-1">
                          <Phone className="w-3.5 h-3.5" aria-hidden="true" />
                          {seller.phone}
                        </span>
                      )}
                      {(seller.city || seller.state) && (
                        <span className="inline-flex items-center gap-1">
                          <MapPin className="w-3.5 h-3.5" aria-hidden="true" />
                          {[seller.city, seller.state].filter(Boolean).join(", ")}
                        </span>
                      )}
                      {seller.payoutUpiId && (
                        <span className="inline-flex items-center gap-1">
                          <CreditCard className="w-3.5 h-3.5" aria-hidden="true" />
                          {seller.payoutUpiId}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-3 lg:gap-5 text-caption">
                    <div>
                      <p className="text-[11px] text-text-muted">Products</p>
                      <p className="font-semibold text-text-primary tabular-nums">
                        {summary?.productCount ?? 0}
                      </p>
                    </div>
                    <div>
                      <p className="text-[11px] text-text-muted">Net earnings</p>
                      <p className="font-semibold text-status-success tabular-nums">
                        {formatINR(summary?.netEarnings ?? 0)}
                      </p>
                    </div>
                    <div>
                      <p className="text-[11px] text-text-muted">Pending payout</p>
                      <p className="font-semibold text-text-primary tabular-nums">
                        {formatINR(summary?.pendingPayout ?? 0)}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center justify-between lg:justify-end gap-2 shrink-0">
                    <Switch
                      checked={seller.isActive}
                      onCheckedChange={(checked) => void toggleActive(seller, checked)}
                      disabled={busyId === seller.sellerId}
                      aria-label={`${seller.isActive ? "Deactivate" : "Activate"} ${seller.displayName}`}
                    />
                    <Button
                      variant="secondary"
                      size="sm"
                      leftIcon={<Pencil className="w-4 h-4" />}
                      onClick={() => openEdit(seller)}
                    >
                      Edit
                    </Button>
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      <Modal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? "Edit seller" : "Add seller"}
        description="Contact and payout details are visible to platform admins only."
        size="lg"
      >
        <div className="space-y-4 max-h-[70vh] overflow-y-auto pr-1">
          {formError && (
            <div role="alert" className="flex items-start gap-2 rounded-xl bg-status-error-subtle border border-status-error/30 p-3 text-caption text-status-error">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{formError}</span>
            </div>
          )}

          <div className="grid gap-4 sm:grid-cols-2">
            <Input
              label="Display name"
              value={form.displayName}
              onChange={(event) => setForm((current) => ({ ...current, displayName: event.target.value }))}
              placeholder="e.g. Meera Studio"
              required
            />
            <Input
              label="Email"
              type="email"
              value={form.email}
              onChange={(event) => setForm((current) => ({ ...current, email: event.target.value }))}
              placeholder="seller@example.in"
              required
            />
            <Input
              label="Phone"
              value={form.phone}
              onChange={(event) => setForm((current) => ({ ...current, phone: event.target.value }))}
              placeholder="9876543210"
            />
            <Input
              label="Business name"
              value={form.businessName}
              onChange={(event) => setForm((current) => ({ ...current, businessName: event.target.value }))}
            />
            <Input
              label="City"
              value={form.city}
              onChange={(event) => setForm((current) => ({ ...current, city: event.target.value }))}
            />
            <Input
              label="State"
              value={form.state}
              onChange={(event) => setForm((current) => ({ ...current, state: event.target.value }))}
            />
          </div>

          <div className="pt-2 border-t border-border">
            <h4 className="text-body-sm font-semibold text-text-primary mb-3">Shipping</h4>
            <Input
              label="Shiprocket pickup location"
              value={form.pickupLocationName}
              onChange={(event) =>
                setForm((current) => ({ ...current, pickupLocationName: event.target.value }))
              }
              placeholder="Primary"
              helperText="Exact pickup nickname from your Shiprocket account (Settings → Addresses). Leave blank to use the store default. Used when this seller's orders are shipped."
            />
          </div>

          <div className="pt-2 border-t border-border">
            <h4 className="text-body-sm font-semibold text-text-primary mb-3">Payout details</h4>
            <div className="space-y-4">
              <Input
                label="UPI ID"
                value={form.payoutUpiId}
                onChange={(event) => setForm((current) => ({ ...current, payoutUpiId: event.target.value }))}
                placeholder="studio@okicici"
                helperText="Used for UPI payouts when provided."
              />
              <div className="grid gap-4 sm:grid-cols-2">
                <Input
                  label="Bank account number"
                  value={form.accountNumber}
                  onChange={(event) => setForm((current) => ({ ...current, accountNumber: event.target.value }))}
                />
                <Input
                  label="IFSC code"
                  value={form.ifscCode}
                  onChange={(event) => setForm((current) => ({ ...current, ifscCode: event.target.value.toUpperCase() }))}
                  placeholder="HDFC0000123"
                />
                <Input
                  label="Beneficiary name"
                  value={form.beneficiaryName}
                  onChange={(event) => setForm((current) => ({ ...current, beneficiaryName: event.target.value }))}
                />
                <Input
                  label="Bank name"
                  value={form.bankName}
                  onChange={(event) => setForm((current) => ({ ...current, bankName: event.target.value }))}
                />
              </div>
              {isAdmin && (
                <Input
                  label="Razorpay Route linked account ID"
                  value={form.razorpayLinkedAccountId}
                  onChange={(event) =>
                    setForm((current) => ({
                      ...current,
                      razorpayLinkedAccountId: event.target.value.trim(),
                    }))
                  }
                  placeholder="acc_XXXXXXXXXXXXXXXX"
                  helperText="Optional. Only used when payouts.mode is set to razorpay_route; leave blank for manual payouts."
                />
              )}
            </div>
          </div>

          <div className="flex items-center justify-between gap-3 rounded-xl bg-surface-soft px-3 py-2">
            <div>
              <p className="text-body-sm font-medium text-text-primary">Active</p>
              <p className="text-[11px] text-text-muted">
                Inactive sellers cannot sign in to the seller panel.
              </p>
            </div>
            <Switch
              checked={form.isActive}
              onCheckedChange={(checked) => setForm((current) => ({ ...current, isActive: checked }))}
              aria-label="Seller active"
            />
          </div>

          <div className="flex gap-2 pt-1">
            <Button variant="outline" size="md" fullWidth onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button variant="primary" size="md" fullWidth isLoading={isSaving} onClick={() => void saveSeller()}>
              {editing ? "Save changes" : "Add seller"}
            </Button>
          </div>
        </div>
      </Modal>

      {filtered.length > 0 && (
        <p className="mt-4 text-[11px] text-text-muted flex items-center gap-1.5">
          <Search className="w-3.5 h-3.5" aria-hidden="true" />
          Showing {filtered.length} of {accounts.length} seller accounts.
        </p>
      )}
    </div>
  );
}
