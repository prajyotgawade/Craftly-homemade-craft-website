"use client";

import React, { useState } from "react";
import { Truck, RotateCcw, CheckCircle2, ShieldCheck, XCircle } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { siteConfig } from "@/config/site";
import { useStoreSettings } from "@/hooks/useStoreSettings";
import { shippingRepository } from "@/lib/repositories/shippingRepository";

export interface DeliveryCheckerProps {
  shippingNote?: string;
  returnNote?: string;
}

export const DeliveryChecker: React.FC<DeliveryCheckerProps> = ({
  shippingNote,
  returnNote,
}) => {
  const [pincode, setPincode] = useState("");
  const [checkedPin, setCheckedPin] = useState<string | null>(null);
  const [available, setAvailable] = useState<boolean | null>(null);
  const [estimatedDays, setEstimatedDays] = useState<number | null>(null);
  const [isChecking, setIsChecking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const settings = useStoreSettings();

  const handleCheck = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanPin = pincode.trim();

    if (!/^[1-9][0-9]{5}$/.test(cleanPin)) {
      setError("Please enter a valid 6-digit Indian PIN code.");
      setCheckedPin(null);
      return;
    }

    setError(null);
    setIsChecking(true);
    try {
      // Server action: cached per pincode + rate-limited. Returns only the
      // friendly outcome — never courier names or rates.
      const result = await shippingRepository.checkDelivery(cleanPin);
      setCheckedPin(cleanPin);
      setAvailable(result.available);
      setEstimatedDays(result.estimatedDays);
    } catch {
      setError("Could not check serviceability — please try again.");
      setCheckedPin(null);
    } finally {
      setIsChecking(false);
    }
  };

  return (
    <div className="p-4 sm:p-5 rounded-2xl bg-surface-soft border border-border/80 space-y-4">
      <div className="flex items-center gap-2">
        <Truck className="w-5 h-5 text-primary" />
        <h2 className="text-body-sm font-semibold text-text-primary">
          Check Delivery Serviceability
        </h2>
      </div>

      <form onSubmit={handleCheck} className="flex gap-2">
        <div className="relative flex-1">
          <input
            type="text"
            inputMode="numeric"
            maxLength={6}
            placeholder="Enter 6-digit PIN code"
            value={pincode}
            onChange={(e) => {
              setPincode(e.target.value);
              if (error) setError(null);
            }}
            className="w-full h-10 px-3 text-body-sm bg-surface rounded-xl border border-border focus:border-primary focus:ring-1 focus:ring-primary focus:outline-none transition-colors"
          />
        </div>

        <Button
          type="submit"
          variant="secondary"
          size="sm"
          isLoading={isChecking}
          className="h-10 px-4 shrink-0 bg-surface border-border hover:bg-border/60"
        >
          Check
        </Button>
      </form>

      {error && (
        <p className="text-caption text-status-error font-medium">{error}</p>
      )}

      {checkedPin && available === false && (
        <div className="p-3 rounded-xl bg-status-error-subtle border border-status-error/30 flex items-start gap-2.5">
          <XCircle className="w-4 h-4 text-status-error shrink-0 mt-0.5" />
          <div className="text-caption space-y-0.5">
            <p className="font-semibold text-status-error">
              We do not deliver to {checkedPin} yet
            </p>
            <p className="text-text-secondary">
              Try another PIN code, or contact support — we may still be able to help.
            </p>
          </div>
        </div>
      )}

      {checkedPin && available !== false && (
        <div className="p-3 rounded-xl bg-status-success-subtle border border-status-success/30 flex items-start gap-2.5">
          <CheckCircle2 className="w-4 h-4 text-status-success shrink-0 mt-0.5" />
          <div className="text-caption space-y-0.5">
            <p className="font-semibold text-status-success">
              Delivery available to {checkedPin}
            </p>
            <p className="text-text-secondary">
              {available && estimatedDays
                ? `Estimated delivery in ${estimatedDays} business day${estimatedDays === 1 ? "" : "s"}.`
                : `Standard delivery in ${siteConfig.shipping.estimatedDaysMin}-${siteConfig.shipping.estimatedDaysMax} business days.`}{" "}
              Free shipping on orders above ₹{settings.freeDeliveryThreshold}.
            </p>
          </div>
        </div>
      )}

      {/* Trust Details */}
      <div className="pt-2 border-t border-border/60 space-y-2.5 text-caption text-text-secondary">
        <div className="flex items-start gap-2.5">
          <Truck className="w-4 h-4 text-primary shrink-0 mt-0.5" />
          <span>{shippingNote || "Handcrafted to order. Dispatched within 24-48 hours via express courier."}</span>
        </div>

        <div className="flex items-start gap-2.5">
          <RotateCcw className="w-4 h-4 text-secondary shrink-0 mt-0.5" />
          <span>{returnNote || `${siteConfig.shipping.returnWindowDays}-day replacement guarantee for transit breakage.`}</span>
        </div>

        <div className="flex items-start gap-2.5">
          <ShieldCheck className="w-4 h-4 text-status-success shrink-0 mt-0.5" />
          <span>100% Genuine artisan product. Handmade by independent artisans.</span>
        </div>
      </div>
    </div>
  );
};

