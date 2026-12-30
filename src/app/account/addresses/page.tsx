"use client";

import React, { useState, useEffect, useCallback } from "react";
import Link from "next/link";
import { ArrowLeft, Plus, MapPin, AlertCircle, Info } from "lucide-react";
import { Address } from "@/types";
import { useAuth } from "@/context/AuthContext";
import { addressRepository } from "@/lib/repositories/addressRepository";
import { AddressCard } from "@/components/address/AddressCard";
import { AddressFormModal } from "@/components/address/AddressFormModal";
import { AddressFormInput } from "@/lib/validation";
import { AuthGuard } from "@/components/auth/AuthGuard";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { Skeleton } from "@/components/ui/Skeleton";
import { useToast } from "@/components/ui/Toast";
import { featureFlags } from "@/config/features";

function AddressesContent() {
  const { user } = useAuth();
  const { showToast } = useToast();

  const [addresses, setAddresses] = useState<Address[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingAddress, setEditingAddress] = useState<Address | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [addressToDelete, setAddressToDelete] = useState<Address | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const loadAddresses = useCallback(async () => {
    if (!user) return;
    setIsLoading(true);
    setLoadError(null);
    try {
      const list = await addressRepository.list(user.id);
      setAddresses(list);
    } catch {
      setLoadError("We couldn't load your saved addresses. Please try again.");
    } finally {
      setIsLoading(false);
    }
  }, [user]);

  useEffect(() => {
    loadAddresses();
  }, [loadAddresses]);

  const handleOpenAdd = () => {
    if (addresses.length >= featureFlags.maxSavedAddresses) {
      showToast({
        type: "warning",
        title: "Address Limit Reached",
        description: `You can save up to ${featureFlags.maxSavedAddresses} delivery addresses. Please edit or delete an existing one.`,
      });
      return;
    }
    setEditingAddress(null);
    setIsModalOpen(true);
  };

  const handleOpenEdit = (addr: Address) => {
    setEditingAddress(addr);
    setIsModalOpen(true);
  };

  const handleSave = async (data: AddressFormInput) => {
    if (!user) return;
    setIsSaving(true);
    try {
      if (editingAddress) {
        await addressRepository.update(editingAddress.id, data);
        showToast({
          type: "success",
          title: "Address Updated",
          description: "Your delivery address has been saved.",
        });
      } else {
        await addressRepository.create({
          ...data,
          userId: user.id,
        });
        showToast({
          type: "success",
          title: "Address Added",
          description: "New delivery address saved to your profile.",
        });
      }
      setIsModalOpen(false);
      setEditingAddress(null);
      await loadAddresses();
    } catch (e: unknown) {
      const err = e as Error;
      showToast({
        type: "error",
        title: "Error Saving Address",
        description: err.message || "Failed to save address. Please try again.",
      });
    } finally {
      setIsSaving(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!user || !addressToDelete) return;
    setIsDeleting(true);
    try {
      await addressRepository.remove(addressToDelete.id, user.id);
      setAddressToDelete(null);
      showToast({
        type: "info",
        title: "Address Removed",
        description: "Delivery address has been deleted.",
      });
      await loadAddresses();
    } catch {
      showToast({
        type: "error",
        title: "Error",
        description: "Could not remove address.",
      });
    } finally {
      setIsDeleting(false);
    }
  };

  const handleSetDefault = async (id: string) => {
    if (!user) return;
    try {
      await addressRepository.setDefault(id, user.id);
      showToast({
        type: "success",
        title: "Default Address Updated",
        description: "This address will be preselected during checkout.",
      });
      await loadAddresses();
    } catch {
      showToast({
        type: "error",
        title: "Error",
        description: "Could not update default address.",
      });
    }
  };

  const isLimitReached = addresses.length >= featureFlags.maxSavedAddresses;

  return (
    <div className="space-y-6 py-2">
      {/* Header and Breadcrumb */}
      <div>
        <Link
          href="/account"
          className="inline-flex items-center gap-1.5 min-h-[44px] text-caption font-medium text-text-secondary hover:text-text-primary transition-colors mb-1"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back to Account</span>
        </Link>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h1 className="text-display-sm font-bold text-text-primary">
              Delivery Addresses
            </h1>
            <p className="text-caption text-text-secondary">
              Manage your delivery locations ({addresses.length}/{featureFlags.maxSavedAddresses} saved)
            </p>
          </div>

          <Button
            variant="primary"
            size="md"
            onClick={handleOpenAdd}
            disabled={isLimitReached}
            leftIcon={<Plus className="w-4 h-4" />}
            className="self-start sm:self-auto"
          >
            Add new address
          </Button>
        </div>
      </div>

      {/* Address limit note if reached */}
      {isLimitReached && (
        <div className="p-3.5 rounded-2xl bg-surface-soft border border-border/80 flex items-center gap-2.5 text-caption text-text-secondary">
          <Info className="w-4 h-4 text-primary shrink-0" />
          <span>
            You have reached the maximum limit of {featureFlags.maxSavedAddresses} saved addresses. Please edit or delete an existing address to add a new one.
          </span>
        </div>
      )}

      {/* Content */}
      {isLoading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <Skeleton className="h-48 w-full rounded-2xl" />
          <Skeleton className="h-48 w-full rounded-2xl" />
        </div>
      ) : loadError ? (
        <div className="p-6 rounded-2xl bg-surface border border-status-error/30 text-center space-y-3">
          <AlertCircle className="w-8 h-8 text-status-error mx-auto" />
          <p className="text-body-sm text-text-primary font-medium">{loadError}</p>
          <Button variant="secondary" size="md" onClick={loadAddresses}>
            Retry
          </Button>
        </div>
      ) : addresses.length > 0 ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {addresses.map((addr) => (
            <AddressCard
              key={addr.id}
              address={addr}
              onEdit={handleOpenEdit}
              onRequestDelete={setAddressToDelete}
              onSetDefault={handleSetDefault}
              isDeleting={isDeleting && addressToDelete?.id === addr.id}
            />
          ))}
        </div>
      ) : (
        <EmptyState
          icon={<MapPin className="w-8 h-8 text-primary" />}
          title="No addresses saved yet"
          description="Save a delivery address for faster checkout on your handcrafted orders."
          actionLabel="Add new address"
          onAction={handleOpenAdd}
        />
      )}

      {/* Address Add / Edit Modal */}
      <AddressFormModal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        initialData={editingAddress}
        onSave={handleSave}
        isSaving={isSaving}
      />

      {/* Delete Confirm Dialog */}
      <ConfirmDialog
        isOpen={Boolean(addressToDelete)}
        onClose={() => setAddressToDelete(null)}
        onConfirm={handleConfirmDelete}
        title="Delete this address?"
        description={
          addressToDelete
            ? `Remove ${addressToDelete.fullName}'s address (${addressToDelete.city} - ${addressToDelete.pincode}) from your saved addresses?`
            : undefined
        }
        confirmLabel="Delete Address"
        cancelLabel="Cancel"
        variant="danger"
        isLoading={isDeleting}
      />
    </div>
  );
}

export default function AddressesPage() {
  return (
    <AuthGuard>
      <AddressesContent />
    </AuthGuard>
  );
}
