"use client";

import React, { useState, useEffect, useRef } from "react";
import Link from "next/link";
import type { QRCodeToDataURLOptions } from "qrcode";
import {
  Copy,
  Check,
  Smartphone,
  Clock,
  ShieldCheck,
  ArrowLeft,
  AlertCircle,
} from "lucide-react";
import { Order } from "@/types";
import { paymentsConfig } from "@/config/payments";
import { paymentService } from "@/lib/payments/paymentService";
import { validateUtr } from "@/lib/orderMath";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Badge } from "@/components/ui/Badge";
import { useToast } from "@/components/ui/Toast";
import { formatINR } from "@/lib/utils";

export interface ManualUpiPaymentViewProps {
  order: Order;
  onVerificationSubmitted: (updatedOrder: Order) => void;
}

export const ManualUpiPaymentView: React.FC<ManualUpiPaymentViewProps> = ({
  order,
  onVerificationSubmitted,
}) => {
  const { showToast } = useToast();
  const [qrDataUrl, setQrDataUrl] = useState<string>("");
  const [qrError, setQrError] = useState<boolean>(false);
  const [copied, setCopied] = useState(false);
  const [utr, setUtr] = useState("");
  const [utrError, setUtrError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [secondsLeft, setSecondsLeft] = useState(
    paymentsConfig.manualUpiDetails.countdownSeconds
  );
  const submittingRef = useRef(false);

  const upiUri = paymentService.buildUpiDeepLink(order);
  const { upiId, payeeName, instructions } = paymentsConfig.manualUpiDetails;

  // Generate QR code from standard upi:// link. The qrcode library (~35 kB)
  // is dynamic-imported so it stays out of the checkout page's first load.
  useEffect(() => {
    let active = true;
    import("qrcode")
      .then(({ default: QRCode }) =>
        QRCode.toDataURL(upiUri, {
          width: 220,
          margin: 2,
          color: {
            dark: "#1F1B16",
            light: "#FFFFFF",
          },
        } satisfies QRCodeToDataURLOptions)
      )
      .then((url) => {
        if (active) {
          setQrDataUrl(url);
          setQrError(false);
        }
      })
      .catch(() => {
        if (active) setQrError(true);
      });

    return () => {
      active = false;
    };
  }, [upiUri]);

  // 15-minute countdown anchored to order creation or mount
  useEffect(() => {
    const startMs = new Date(order.createdAt).getTime();
    const totalMs = paymentsConfig.manualUpiDetails.countdownSeconds * 1000;

    const tick = () => {
      const elapsed = Date.now() - startMs;
      const remaining = Math.max(0, Math.floor((totalMs - elapsed) / 1000));
      setSecondsLeft(remaining);
    };

    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [order.createdAt]);

  const minutes = Math.floor(secondsLeft / 60)
    .toString()
    .padStart(2, "0");
  const seconds = (secondsLeft % 60).toString().padStart(2, "0");

  const handleCopyUpi = async () => {
    try {
      await navigator.clipboard.writeText(upiId);
      setCopied(true);
      showToast({
        type: "success",
        title: "UPI ID copied",
        description: `${upiId} copied to clipboard.`,
      });
      setTimeout(() => setCopied(false), 2000);
    } catch {
      showToast({
        type: "error",
        title: "Copy failed",
        description: `Please copy ${upiId} manually.`,
      });
    }
  };

  const handleSubmitUtr = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting || submittingRef.current) return;

    const validation = validateUtr(utr);
    if (!validation.isValid || !validation.cleanUtr) {
      setUtrError(validation.error || "Invalid UTR number.");
      return;
    }

    setUtrError(null);
    submittingRef.current = true;
    setIsSubmitting(true);
    try {
      const result = await paymentService.submitManualUpiUtr(
        order.id,
        validation.cleanUtr
      );
      onVerificationSubmitted(result.order);
    } catch (err: unknown) {
      const errorObj = err as Error;
      setUtrError(errorObj.message || "Could not submit UTR. Please try again.");
    } finally {
      setIsSubmitting(false);
      submittingRef.current = false;
    }
  };

  return (
    <div className="max-w-xl space-y-6 py-2">
      <Link
        href={`/checkout?step=payment&retryOrderId=${encodeURIComponent(order.id)}`}
        className="inline-flex items-center gap-1.5 min-h-[44px] text-caption font-medium text-text-secondary hover:text-text-primary transition-colors"
      >
        <ArrowLeft className="w-4 h-4" />
        <span>Choose another payment method</span>
      </Link>

      <div className="bg-surface rounded-3xl border border-border/80 shadow-soft-md p-5 sm:p-7 space-y-6">
        {/* Header & Countdown */}
        <div className="flex items-start justify-between gap-3 flex-wrap">
          <div>
            <Badge variant="secondary" size="sm" className="mb-2">
              Manual UPI Payment
            </Badge>
            <h1 className="text-h2 font-bold text-text-primary">
              Pay {formatINR(order.totalPayable)}
            </h1>
            <p className="text-caption text-text-secondary mt-0.5">
              Order {order.orderNumber} · Payee: <strong className="text-text-primary">{payeeName}</strong>
            </p>
          </div>

          <div
            aria-label="Payment timer"
            aria-live="polite"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-surface-soft border border-border text-caption font-mono font-semibold text-text-primary"
          >
            <Clock className="w-3.5 h-3.5 text-primary" />
            <span>
              {secondsLeft > 0 ? `${minutes}:${seconds}` : "Expired"}
            </span>
          </div>
        </div>

        {/* QR Code & UPI ID Card */}
        <div className="p-5 rounded-2xl bg-surface-soft/70 border border-border/70 flex flex-col items-center text-center space-y-4">
          {qrError ? (
            <div className="w-52 h-52 rounded-2xl bg-surface border border-border flex flex-col items-center justify-center p-4 text-caption text-text-muted gap-2">
              <AlertCircle className="w-6 h-6 text-status-warning" />
              <span>Could not render QR. Use the UPI ID or app button below.</span>
            </div>
          ) : qrDataUrl ? (
            <div className="p-3 bg-white rounded-2xl border border-border shadow-soft-xs">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={qrDataUrl}
                alt={`UPI QR code to pay ${formatINR(order.totalPayable)} to ${payeeName}`}
                width={200}
                height={200}
                className="w-48 h-48 sm:w-52 sm:h-52"
              />
            </div>
          ) : (
            <div className="w-52 h-52 rounded-2xl bg-surface animate-pulse border border-border" />
          )}

          {/* UPI ID + Copy */}
          <div className="w-full max-w-xs flex items-center justify-between gap-2 px-3.5 py-2 rounded-xl bg-surface border border-border">
            <div className="text-left min-w-0">
              <span className="text-[11px] text-text-muted block">UPI ID</span>
              <span className="font-mono text-body-sm font-semibold text-text-primary truncate block">
                {upiId}
              </span>
            </div>
            <Button
              type="button"
              variant="secondary"
              size="md"
              onClick={handleCopyUpi}
              leftIcon={
                copied ? (
                  <Check className="w-4 h-4 text-status-success" />
                ) : (
                  <Copy className="w-4 h-4" />
                )
              }
              aria-label="Copy UPI ID"
            >
              {copied ? "Copied" : "Copy"}
            </Button>
          </div>

          {/* Mobile Open UPI App Deep Link */}
          <a
            href={upiUri}
            className="w-full max-w-xs sm:hidden inline-flex items-center justify-center gap-2 h-11 min-h-[44px] px-5 text-body-sm font-medium rounded-xl bg-transparent text-text-primary border border-border hover:bg-surface-soft transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          >
            <Smartphone className="w-4 h-4 text-primary" />
            <span>Open UPI app</span>
          </a>

          <p className="text-caption text-text-secondary max-w-sm">
            {instructions}
          </p>
        </div>

        {/* UTR Submission Form */}
        <form onSubmit={handleSubmitUtr} noValidate className="space-y-4">
          <Input
            id="manual-upi-utr"
            label="12-digit UTR / UPI Reference Number *"
            placeholder="e.g. 432189012345"
            type="text"
            inputMode="numeric"
            maxLength={12}
            value={utr}
            onChange={(e) => {
              const cleaned = e.target.value.replace(/\D/g, "").slice(0, 12);
              setUtr(cleaned);
              if (utrError) setUtrError(null);
            }}
            error={utrError || undefined}
            helperText="Find this 12-digit reference number in your UPI app's transaction details."
            required
          />

          <Button
            type="submit"
            variant="primary"
            size="lg"
            fullWidth
            isLoading={isSubmitting}
          >
            I&apos;ve paid
          </Button>
        </form>

        {/* Calm Verification Expectation Note */}
        <div className="p-3.5 rounded-xl bg-surface-soft border border-border/70 flex items-start gap-2.5 text-caption text-text-secondary">
          <ShieldCheck className="w-4 h-4 text-status-success shrink-0 mt-0.5" />
          <span>
            Once submitted, we&apos;ll verify your payment — this usually completes within a few hours.
          </span>
        </div>
      </div>
    </div>
  );
};
