"use client";

import React from "react";
import { Address } from "@/types";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { MapPin, Phone, Home, Briefcase, Building, Edit3, Trash2, CheckCircle2 } from "lucide-react";
import { cn } from "@/lib/utils";

export interface AddressCardProps {
  address: Address;
  onEdit: (address: Address) => void;
  onRequestDelete: (address: Address) => void;
  onSetDefault: (addressId: string) => void;
  isDeleting?: boolean;
}

export const AddressCard: React.FC<AddressCardProps> = ({
  address,
  onEdit,
  onRequestDelete,
  onSetDefault,
  isDeleting = false,
}) => {
  const TypeIconComponent =
    {
      home: Home,
      work: Briefcase,
      other: Building,
    }[address.type] || MapPin;

  return (
    <div
      className={cn(
        "p-5 rounded-2xl bg-surface border transition-all duration-150 relative flex flex-col justify-between",
        address.isDefault
          ? "border-primary/50 shadow-soft-sm ring-1 ring-primary/20 bg-primary-subtle/10"
          : "border-border/80 hover:border-border hover:shadow-soft-xs"
      )}
    >
      <div className="space-y-3">
        {/* Top Header: Name + Type Chip + Default Badge */}
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-2">
            <span className="font-semibold text-text-primary text-body">
              {address.fullName}
            </span>
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-surface-soft border border-border text-text-secondary capitalize">
              <TypeIconComponent className="w-3 h-3 text-text-muted" />
              {address.type}
            </span>
          </div>

          {address.isDefault && (
            <Badge variant="primary" size="sm" className="font-semibold">
              <CheckCircle2 className="w-3 h-3 mr-1" />
              Default
            </Badge>
          )}
        </div>

        {/* Address Lines */}
        <div className="text-body-sm text-text-secondary leading-relaxed space-y-0.5">
          <p>{address.addressLine1}</p>
          {address.addressLine2 && <p>{address.addressLine2}</p>}
          {address.landmark && (
            <p className="text-text-muted text-caption">
              Landmark: {address.landmark}
            </p>
          )}
          <p className="font-medium text-text-primary pt-0.5">
            {address.city}, {address.state} —{" "}
            <span className="font-mono text-primary font-bold">
              {address.pincode}
            </span>
          </p>
        </div>

        {/* Phone */}
        <div className="flex items-center gap-2 text-caption text-text-secondary pt-1">
          <Phone className="w-3.5 h-3.5 text-text-muted shrink-0" />
          <span>Mobile: +91 {address.phone}</span>
          {address.alternativePhone && (
            <span className="text-text-muted">
              · Alt: +91 {address.alternativePhone}
            </span>
          )}
        </div>
      </div>

      {/* Action Footer (all buttons >= 44px touch target) */}
      <div className="mt-5 pt-3 border-t border-border/60 flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-2">
          {!address.isDefault && (
            <Button
              type="button"
              variant="ghost"
              size="md"
              onClick={() => onSetDefault(address.id)}
              className="text-caption px-3 text-text-secondary hover:text-primary font-medium"
            >
              Set as default
            </Button>
          )}
        </div>

        <div className="flex items-center gap-2 ml-auto">
          <Button
            type="button"
            variant="outline"
            size="md"
            onClick={() => onEdit(address)}
            leftIcon={<Edit3 className="w-3.5 h-3.5" />}
            className="text-caption px-3.5"
          >
            Edit
          </Button>

          <Button
            type="button"
            variant="ghost"
            size="md"
            isLoading={isDeleting}
            onClick={() => onRequestDelete(address)}
            leftIcon={<Trash2 className="w-3.5 h-3.5 text-status-error" />}
            className="text-caption px-3 text-text-muted hover:text-status-error hover:bg-status-error-subtle"
            aria-label={`Delete address for ${address.fullName}`}
          >
            Delete
          </Button>
        </div>
      </div>
    </div>
  );
};
