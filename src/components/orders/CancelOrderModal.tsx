"use client";

import React, { useState, useEffect, useRef } from "react";
import { AlertTriangle } from "lucide-react";
import { BottomSheet } from "@/components/ui/BottomSheet";
import { Button } from "@/components/ui/Button";
import { cn } from "@/lib/utils";

export interface CancelOrderModalProps {
  isOpen: boolean;
  orderNumber: string;
  isPaidOrder: boolean;
  onClose: () => void;
  onConfirmCancel: (fullReason: string) => Promise<void>;
}

const CANCELLATION_REASONS = [
  "Ordered by mistake",
  "Changed my mind",
  "Incorrect delivery address",
  "Expected delivery takes too long",
  "Found an alternative item",
  "Other",
];

export const CancelOrderModal: React.FC<CancelOrderModalProps> = ({
  isOpen,
  orderNumber,
  isPaidOrder,
  onClose,
  onConfirmCancel,
}) => {
  const [reason, setReason] = useState("");
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const submitLockRef = useRef(false);

  useEffect(() => {
    if (isOpen) {
      setReason("");
      setNote("");
      setError(null);
      submitLockRef.current = false;
    }
  }, [isOpen]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting || submitLockRef.current) return;

    if (!reason.trim()) {
      setError("Please select a reason for cancelling this order.");
      return;
    }

    setError(null);
    submitLockRef.current = true;
    setIsSubmitting(true);

    try {
      const fullReason = note.trim()
        ? `${reason.trim()} — ${note.trim()}`
        : reason.trim();
      await onConfirmCancel(fullReason);
      onClose();
    } catch (err: unknown) {
      const errorObj = err as Error;
      setError(errorObj.message || "Could not cancel order. Please try again.");
    } finally {
      setIsSubmitting(false);
      submitLockRef.current = false;
    }
  };

  return (
    <BottomSheet
      isOpen={isOpen}
      onClose={isSubmitting ? () => {} : onClose}
      title={`Cancel order #${orderNumber}`}
    >
      <form onSubmit={handleSubmit} noValidate className="space-y-4 py-1">
        <div className="p-3.5 rounded-xl bg-status-warning-subtle border border-status-warning/30 flex items-start gap-2.5 text-caption text-text-primary">
          <AlertTriangle className="w-4 h-4 text-status-warning shrink-0 mt-0.5" aria-hidden="true" />
          <span>
            {isPaidOrder
              ? "Once cancelled, your refund will be processed within 5–7 business days to your original payment method."
              : "Are you sure you want to cancel this order? This action cannot be undone."}
          </span>
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="cancel-reason-select"
            className="block text-caption font-semibold text-text-primary"
          >
            Reason for cancellation *
          </label>
          <select
            id="cancel-reason-select"
            value={reason}
            aria-invalid={!!error}
            aria-describedby={error ? "cancel-reason-error" : undefined}
            onChange={(e) => {
              setReason(e.target.value);
              if (error) setError(null);
            }}
            className={cn(
              "w-full h-11 px-3 bg-surface rounded-xl border border-border text-body-sm text-text-primary focus:border-primary focus:ring-1 focus:ring-primary focus:outline-none transition-colors",
              error && "border-status-error focus:border-status-error focus:ring-status-error"
            )}
          >
            <option value="">Select a reason</option>
            {CANCELLATION_REASONS.map((r) => (
              <option key={r} value={r}>
                {r}
              </option>
            ))}
          </select>
          {error && (
            <p
              id="cancel-reason-error"
              role="alert"
              className="text-caption text-status-error font-medium"
            >
              {error}
            </p>
          )}
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="cancel-note"
            className="block text-caption font-semibold text-text-primary"
          >
            Additional note (Optional)
          </label>
          <textarea
            id="cancel-note"
            rows={3}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Any additional details..."
            className="w-full p-3 bg-surface rounded-xl border border-border text-body-sm text-text-primary placeholder:text-text-muted focus:border-primary focus:ring-1 focus:ring-primary focus:outline-none transition-colors"
          />
        </div>

        <div className="flex gap-3 pt-2">
          <Button
            type="button"
            variant="outline"
            size="md"
            fullWidth
            onClick={onClose}
            disabled={isSubmitting}
          >
            Keep Order
          </Button>
          <Button
            type="submit"
            variant="primary"
            size="md"
            fullWidth
            isLoading={isSubmitting}
            className="bg-status-error hover:bg-status-error/90 active:bg-status-error/90 text-white"
          >
            Confirm Cancellation
          </Button>
        </div>
      </form>
    </BottomSheet>
  );
};
