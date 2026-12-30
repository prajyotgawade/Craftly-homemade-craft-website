"use client";

import React, { useState } from "react";
import { ShieldCheck, CheckCircle2, XCircle, Ban } from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { GatewayOutcome } from "@/lib/payments/paymentService";
import { formatINR } from "@/lib/utils";

export interface PaymentGatewaySheetProps {
  isOpen: boolean;
  provider: "razorpay" | "cashfree";
  orderNumber: string;
  amount: number;
  onOutcome: (outcome: GatewayOutcome) => Promise<void>;
  onClose: () => void;
}

export const PaymentGatewaySheet: React.FC<PaymentGatewaySheetProps> = ({
  isOpen,
  provider,
  orderNumber,
  amount,
  onOutcome,
  onClose,
}) => {
  const [processingOutcome, setProcessingOutcome] = useState<GatewayOutcome | null>(null);

  const providerTitle = provider === "razorpay" ? "Razorpay" : "Cashfree";

  const handleAction = async (outcome: GatewayOutcome) => {
    if (processingOutcome) return;
    setProcessingOutcome(outcome);
    try {
      await onOutcome(outcome);
    } finally {
      setProcessingOutcome(null);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={processingOutcome ? () => {} : onClose}
      title="Secure payment"
      description={`Simulated ${providerTitle} checkout`}
      size="md"
    >
      <div className="space-y-5 pt-1">
        {/* Test mode banner */}
        <div className="p-3.5 rounded-xl bg-status-warning-subtle border border-status-warning/30 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-caption font-semibold text-text-primary">
            <ShieldCheck className="w-4 h-4 text-status-warning shrink-0" />
            <span>Test mode — no real money</span>
          </div>
          <Badge variant="warning" size="sm">
            {providerTitle} Mock
          </Badge>
        </div>

        {/* Amount & Order Snapshot */}
        <div className="p-4 rounded-2xl bg-surface-soft border border-border/70 flex items-center justify-between gap-3">
          <div>
            <p className="text-caption text-text-muted">Order {orderNumber}</p>
            <p className="text-body-sm font-semibold text-text-primary mt-0.5">
              Craftly Prepaid Checkout
            </p>
          </div>
          <div className="text-right">
            <span className="text-[11px] text-text-muted block">Payable</span>
            <span className="text-h2 font-bold text-text-primary">
              {formatINR(amount)}
            </span>
          </div>
        </div>

        {/* Simulation Controls */}
        <div className="space-y-2.5">
          <p className="text-caption text-text-secondary">
            Choose a test outcome to continue:
          </p>

          <Button
            type="button"
            variant="primary"
            size="lg"
            fullWidth
            isLoading={processingOutcome === "success"}
            disabled={processingOutcome !== null}
            onClick={() => handleAction("success")}
            leftIcon={<CheckCircle2 className="w-4 h-4" />}
          >
            Simulate success
          </Button>

          <Button
            type="button"
            variant="outline"
            size="lg"
            fullWidth
            isLoading={processingOutcome === "failure"}
            disabled={processingOutcome !== null}
            onClick={() => handleAction("failure")}
            leftIcon={<XCircle className="w-4 h-4 text-status-error" />}
            className="border-status-error/40 text-status-error hover:bg-status-error-subtle"
          >
            Simulate failure
          </Button>

          <Button
            type="button"
            variant="ghost"
            size="md"
            fullWidth
            isLoading={processingOutcome === "cancel"}
            disabled={processingOutcome !== null}
            onClick={() => handleAction("cancel")}
            leftIcon={<Ban className="w-4 h-4" />}
          >
            Simulate cancel
          </Button>
        </div>
      </div>
    </Modal>
  );
};
