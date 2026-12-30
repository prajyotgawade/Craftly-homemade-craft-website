"use client";

import React, { useState, useEffect, useRef } from "react";
import { Address } from "@/types";
import { BottomSheet } from "@/components/ui/BottomSheet";
import { Input } from "@/components/ui/Input";
import { Button } from "@/components/ui/Button";
import { INDIAN_STATES, lookupPincode } from "@/data/indianStates";
import { validateAddressForm, validatePhone, AddressFormInput } from "@/lib/validation";
import { Home, Briefcase, Building, Sparkles } from "lucide-react";
import { cn } from "@/lib/utils";

export interface AddressFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialData?: Address | null;
  onSave: (data: AddressFormInput) => Promise<void>;
  isSaving?: boolean;
}

const emptyForm: AddressFormInput = {
  fullName: "",
  phone: "",
  alternativePhone: "",
  pincode: "",
  addressLine1: "",
  addressLine2: "",
  landmark: "",
  city: "",
  state: "",
  type: "home",
  isDefault: false,
};

export const AddressFormModal: React.FC<AddressFormModalProps> = ({
  isOpen,
  onClose,
  initialData,
  onSave,
  isSaving = false,
}) => {
  const [formData, setFormData] = useState<AddressFormInput>(emptyForm);
  const [errors, setErrors] = useState<Partial<Record<keyof AddressFormInput, string>>>({});
  const [autoFilledBadge, setAutoFilledBadge] = useState<string | null>(null);
  const submittingRef = useRef(false);

  useEffect(() => {
    if (initialData) {
      setFormData({
        fullName: initialData.fullName || "",
        phone: initialData.phone || "",
        alternativePhone: initialData.alternativePhone || "",
        pincode: initialData.pincode || "",
        addressLine1: initialData.addressLine1 || "",
        addressLine2: initialData.addressLine2 || "",
        landmark: initialData.landmark || "",
        city: initialData.city || "",
        state: initialData.state || "",
        type: initialData.type || "home",
        isDefault: initialData.isDefault || false,
      });
    } else {
      setFormData(emptyForm);
    }
    setErrors({});
    setAutoFilledBadge(null);
    submittingRef.current = false;
  }, [initialData, isOpen]);

  const handlePincodeChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value.replace(/\D/g, "").slice(0, 6);
    setFormData((prev) => ({ ...prev, pincode: val }));

    if (errors.pincode) {
      setErrors((prev) => ({ ...prev, pincode: undefined }));
    }

    if (val.length === 6) {
      const match = lookupPincode(val);
      if (match) {
        setFormData((prev) => ({
          ...prev,
          city: match.city,
          state: match.state,
        }));
        setErrors((prev) => ({
          ...prev,
          city: undefined,
          state: undefined,
        }));
        setAutoFilledBadge(`Auto-filled ${match.city}, ${match.state}`);
      } else {
        setAutoFilledBadge(null);
      }
    } else {
      setAutoFilledBadge(null);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSaving || submittingRef.current) return;

    const validation = validateAddressForm(formData);
    if (!validation.isValid) {
      setErrors(validation.errors);
      return;
    }

    setErrors({});
    submittingRef.current = true;
    try {
      const cleanPhone = validatePhone(formData.phone).cleanPhone || formData.phone.trim();
      const cleanAltPhone = formData.alternativePhone?.trim()
        ? validatePhone(formData.alternativePhone).cleanPhone || formData.alternativePhone.trim()
        : undefined;

      await onSave({
        ...formData,
        fullName: formData.fullName.trim(),
        phone: cleanPhone,
        alternativePhone: cleanAltPhone,
        pincode: formData.pincode.trim(),
        addressLine1: formData.addressLine1.trim(),
        addressLine2: formData.addressLine2?.trim() || undefined,
        landmark: formData.landmark?.trim() || undefined,
        city: formData.city.trim(),
        state: formData.state.trim(),
      });
    } finally {
      submittingRef.current = false;
    }
  };

  return (
    <BottomSheet
      isOpen={isOpen}
      onClose={isSaving ? () => {} : onClose}
      title={initialData ? "Edit Delivery Address" : "Add New Delivery Address"}
    >
      <form onSubmit={handleSubmit} noValidate className="space-y-4 py-1">
        {/* Full Name & Phone */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Input
            id="address-full-name"
            label="Full Name *"
            placeholder="e.g. Aditi Sharma"
            value={formData.fullName}
            onChange={(e) => {
              setFormData({ ...formData, fullName: e.target.value });
              if (errors.fullName) setErrors({ ...errors, fullName: undefined });
            }}
            error={errors.fullName}
            autoComplete="name"
            required
          />

          <Input
            id="address-phone"
            label="10-digit Mobile Number *"
            placeholder="e.g. 9876543210"
            type="tel"
            inputMode="numeric"
            maxLength={10}
            value={formData.phone}
            onChange={(e) => {
              const cleaned = e.target.value.replace(/\D/g, "");
              setFormData({ ...formData, phone: cleaned });
              if (errors.phone) setErrors({ ...errors, phone: undefined });
            }}
            error={errors.phone}
            autoComplete="tel"
            required
          />
        </div>

        {/* PIN Code & Alternative Phone */}
        <div className="space-y-1.5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-start">
            <Input
              id="address-pincode"
              label="6-Digit PIN Code *"
              placeholder="e.g. 560034"
              type="text"
              inputMode="numeric"
              maxLength={6}
              value={formData.pincode}
              onChange={handlePincodeChange}
              error={errors.pincode}
              autoComplete="postal-code"
              required
            />

            <Input
              id="address-alt-phone"
              label="Alternative Phone (Optional)"
              placeholder="e.g. 9812345678"
              type="tel"
              inputMode="numeric"
              maxLength={10}
              value={formData.alternativePhone || ""}
              onChange={(e) => {
                const cleaned = e.target.value.replace(/\D/g, "");
                setFormData({ ...formData, alternativePhone: cleaned });
                if (errors.alternativePhone) setErrors({ ...errors, alternativePhone: undefined });
              }}
              error={errors.alternativePhone}
              autoComplete="tel"
            />
          </div>

          {autoFilledBadge && (
            <div className="flex items-center gap-1.5 text-[12px] font-medium text-primary bg-primary-subtle px-3 py-1.5 rounded-lg">
              <Sparkles className="w-3.5 h-3.5 shrink-0" />
              <span>{autoFilledBadge}</span>
            </div>
          )}
        </div>

        {/* Address Lines */}
        <Input
          id="address-line-1"
          label="Flat, House no., Building, Apartment *"
          placeholder="e.g. Flat 402, Green Glen Layout"
          value={formData.addressLine1}
          onChange={(e) => {
            setFormData({ ...formData, addressLine1: e.target.value });
            if (errors.addressLine1) setErrors({ ...errors, addressLine1: undefined });
          }}
          error={errors.addressLine1}
          autoComplete="address-line1"
          required
        />

        <Input
          id="address-line-2"
          label="Area, Street, Sector (Optional)"
          placeholder="e.g. Outer Ring Road, Bellandur"
          value={formData.addressLine2 || ""}
          onChange={(e) => setFormData({ ...formData, addressLine2: e.target.value })}
          autoComplete="address-line2"
        />

        {/* Landmark */}
        <Input
          id="address-landmark"
          label="Landmark (Optional)"
          placeholder="e.g. Near EcoSpace Tech Park"
          value={formData.landmark || ""}
          onChange={(e) => setFormData({ ...formData, landmark: e.target.value })}
        />

        {/* City & State Dropdown */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Input
            id="address-city"
            label="City / District *"
            placeholder="e.g. Bengaluru"
            value={formData.city}
            onChange={(e) => {
              setFormData({ ...formData, city: e.target.value });
              if (errors.city) setErrors({ ...errors, city: undefined });
            }}
            error={errors.city}
            autoComplete="address-level2"
            required
          />

          <div className="space-y-1.5 text-left">
            <label
              htmlFor="address-state"
              className="block text-caption font-semibold text-text-primary"
            >
              State / Union Territory *
            </label>
            <select
              id="address-state"
              value={formData.state}
              autoComplete="address-level1"
              aria-invalid={!!errors.state}
              aria-describedby={errors.state ? "address-state-error" : undefined}
              onChange={(e) => {
                setFormData({ ...formData, state: e.target.value });
                if (errors.state) setErrors({ ...errors, state: undefined });
              }}
              className={cn(
                "w-full h-11 px-3 bg-surface rounded-xl border border-border text-body-sm text-text-primary focus:border-primary focus:ring-1 focus:ring-primary focus:outline-none transition-colors",
                errors.state && "border-status-error focus:border-status-error focus:ring-status-error"
              )}
            >
              <option value="">Select State</option>
              {INDIAN_STATES.map((state) => (
                <option key={state} value={state}>
                  {state}
                </option>
              ))}
            </select>
            {errors.state && (
              <p
                id="address-state-error"
                role="alert"
                className="text-caption text-status-error font-medium"
              >
                {errors.state}
              </p>
            )}
          </div>
        </div>

        {/* Address Type Selector */}
        <div className="space-y-1.5 pt-1">
          <span className="block text-caption font-semibold text-text-primary">
            Address Type
          </span>
          <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="Address type">
            {[
              { id: "home", label: "Home", icon: Home },
              { id: "work", label: "Work", icon: Briefcase },
              { id: "other", label: "Other", icon: Building },
            ].map((item) => {
              const isSelected = formData.type === item.id;
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  type="button"
                  role="radio"
                  aria-checked={isSelected}
                  onClick={() =>
                    setFormData({
                      ...formData,
                      type: item.id as "home" | "work" | "other",
                    })
                  }
                  className={cn(
                    "flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl border text-caption font-medium transition-all min-h-[44px]",
                    isSelected
                      ? "border-primary bg-primary-subtle text-primary font-semibold shadow-soft-xs"
                      : "border-border bg-surface text-text-secondary hover:bg-surface-soft"
                  )}
                >
                  <Icon className="w-4 h-4" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Set as Default Address Checkbox */}
        <div className="pt-1">
          <label
            htmlFor="address-is-default"
            className="flex items-center gap-3 min-h-[44px] cursor-pointer select-none"
          >
            <input
              id="address-is-default"
              type="checkbox"
              checked={formData.isDefault}
              onChange={(e) =>
                setFormData({ ...formData, isDefault: e.target.checked })
              }
              className="w-5 h-5 rounded text-primary focus:ring-primary border-border accent-primary"
            />
            <span className="text-body-sm text-text-primary font-medium">
              Make this my default delivery address
            </span>
          </label>
        </div>

        {/* Actions */}
        <div className="flex gap-3 pt-4 border-t border-border/60">
          <Button
            type="button"
            variant="outline"
            size="md"
            fullWidth
            onClick={onClose}
            disabled={isSaving}
          >
            Cancel
          </Button>
          <Button
            type="submit"
            variant="primary"
            size="md"
            fullWidth
            isLoading={isSaving}
          >
            {initialData ? "Save Changes" : "Save Address"}
          </Button>
        </div>
      </form>
    </BottomSheet>
  );
};
