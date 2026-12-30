"use client";

import React from "react";
import { useReducedMotion } from "framer-motion";
import { Check, Circle, XCircle, Clock } from "lucide-react";
import { Order, OrderStatus } from "@/types";
import { ORDER_TIMELINE_STEPS } from "@/lib/orderStatus";
import { cn } from "@/lib/utils";

export interface OrderTimelineProps {
  order: Order;
}

const STEP_INDEX: Record<OrderStatus, number> = {
  pending_payment: 0,
  payment_verification: 0,
  confirmed: 1,
  packed: 2,
  shipped: 3,
  out_for_delivery: 4,
  delivered: 5,
  cancelled: -1,
};

function formatHistoryTime(iso?: string): string | null {
  if (!iso) return null;
  return new Date(iso).toLocaleString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

export const OrderTimeline: React.FC<OrderTimelineProps> = ({ order }) => {
  const shouldReduceMotion = useReducedMotion();
  const isCancelled = order.orderStatus === "cancelled";
  const isVerification = order.orderStatus === "payment_verification";

  const historyMap = new Map<OrderStatus, string>();
  for (const entry of order.statusHistory || []) {
    historyMap.set(entry.status, entry.timestamp);
  }
  if (!historyMap.has("pending_payment")) {
    historyMap.set("pending_payment", order.createdAt);
  }

  // Determine highest non-cancelled step reached
  let highestReachedIndex = STEP_INDEX[order.orderStatus] ?? 0;
  if (isCancelled) {
    highestReachedIndex = 0;
    for (const entry of order.statusHistory || []) {
      const idx = STEP_INDEX[entry.status];
      if (idx !== undefined && idx >= 0 && idx > highestReachedIndex) {
        highestReachedIndex = idx;
      }
    }
  }

  const cancelledTimestamp = formatHistoryTime(historyMap.get("cancelled"));

  return (
    <div className="space-y-4">
      {/* Payment verification banner */}
      {isVerification && (
        <div
          role="status"
          className="p-4 rounded-2xl bg-status-warning-subtle border border-status-warning/30 flex items-start gap-3 text-body-sm"
        >
          <Clock className="w-5 h-5 text-status-warning shrink-0 mt-0.5" aria-hidden="true" />
          <div>
            <p className="font-semibold text-text-primary">
              Payment under verification
            </p>
            <p className="text-caption text-text-secondary mt-0.5">
              We&apos;ve received your UPI reference number and are confirming your payment (usually within a few hours).
            </p>
          </div>
        </div>
      )}

      {/* Refund banner on cancelled paid orders */}
      {isCancelled &&
        (order.paymentStatus === "refund_pending" ||
          order.paymentStatus === "refunded") && (
          <div
            role="status"
            className="p-4 rounded-2xl bg-status-info-subtle border border-status-info/30 flex items-start gap-3 text-body-sm"
          >
            <Clock className="w-5 h-5 text-status-info shrink-0 mt-0.5" aria-hidden="true" />
            <div>
              <p className="font-semibold text-text-primary">
                {order.paymentStatus === "refunded"
                  ? "Refund completed"
                  : "Refund in progress"}
              </p>
              <p className="text-caption text-text-secondary mt-0.5">
                Your refund will be processed within 5–7 business days.
              </p>
            </div>
          </div>
        )}

      {/* Accessible Ordered List Timeline */}
      <ol className="relative space-y-5" aria-label="Order progress timeline">
        {ORDER_TIMELINE_STEPS.map((step, idx) => {
          // If cancelled, only show steps reached before cancellation (and then the red Cancelled node)
          if (isCancelled && idx > highestReachedIndex) {
            return null;
          }

          const isCurrent = !isCancelled && idx === highestReachedIndex;
          const isCompleted = isCancelled
            ? idx <= highestReachedIndex
            : idx < highestReachedIndex || order.orderStatus === "delivered";

          const timestamp = formatHistoryTime(historyMap.get(step.status));

          return (
            <li
              key={step.status}
              aria-current={isCurrent ? "step" : undefined}
              className="relative flex items-start gap-3.5 pl-1"
            >
              {/* Connector line */}
              {(idx < ORDER_TIMELINE_STEPS.length - 1 && !isCancelled) ||
              isCancelled ? (
                <span
                  aria-hidden="true"
                  className={cn(
                    "absolute left-[15px] top-8 bottom-[-22px] w-0.5",
                    isCompleted ? "bg-status-success/60" : "bg-border"
                  )}
                />
              ) : null}

              {/* Status dot */}
              <div
                className={cn(
                  "relative z-10 w-7 h-7 rounded-full flex items-center justify-center shrink-0 border-2 transition-colors",
                  isCompleted
                    ? "bg-status-success border-status-success text-white"
                    : isCurrent
                    ? "bg-primary border-primary text-white"
                    : "bg-surface border-border text-text-muted"
                )}
              >
                {isCurrent && !shouldReduceMotion && (
                  <span
                    aria-hidden="true"
                    className="absolute -inset-1 rounded-full bg-primary/25 animate-pulse"
                  />
                )}
                {isCompleted ? (
                  <>
                    <Check className="w-4 h-4 relative" aria-hidden="true" />
                    <span className="sr-only">Completed</span>
                  </>
                ) : isCurrent ? (
                  <>
                    <Circle className="w-2.5 h-2.5 fill-current relative" aria-hidden="true" />
                    <span className="sr-only">Current step</span>
                  </>
                ) : (
                  <>
                    <Circle className="w-2.5 h-2.5" aria-hidden="true" />
                    <span className="sr-only">Upcoming</span>
                  </>
                )}
              </div>

              {/* Label + Timestamp */}
              <div className="flex-1 min-w-0 pt-0.5">
                <p
                  className={cn(
                    "text-body-sm font-semibold",
                    isCompleted || isCurrent
                      ? "text-text-primary"
                      : "text-text-muted"
                  )}
                >
                  {step.label}
                </p>
                {timestamp && (isCompleted || isCurrent) ? (
                  <p className="text-caption text-text-secondary mt-0.5">
                    {timestamp}
                  </p>
                ) : isCurrent && isVerification && idx === 0 ? (
                  <p className="text-caption text-status-warning mt-0.5 font-medium">
                    Awaiting UPI payment confirmation
                  </p>
                ) : null}
              </div>
            </li>
          );
        })}

        {/* Red Cancelled End Node */}
        {isCancelled && (
          <li aria-current="step" className="relative flex items-start gap-3.5 pl-1">
            <div className="relative z-10 w-7 h-7 rounded-full flex items-center justify-center shrink-0 bg-status-error text-white border-2 border-status-error">
              <XCircle className="w-4 h-4" aria-hidden="true" />
              <span className="sr-only">Order cancelled</span>
            </div>
            <div className="flex-1 min-w-0 pt-0.5">
              <p className="text-body-sm font-semibold text-status-error">
                Cancelled
              </p>
              {cancelledTimestamp && (
                <p className="text-caption text-text-secondary mt-0.5">
                  {cancelledTimestamp}
                </p>
              )}
              {order.cancellationReason && (
                <p className="text-caption text-text-primary mt-1 bg-status-error-subtle/70 border border-status-error/20 rounded-xl px-3 py-2">
                  Reason: {order.cancellationReason}
                </p>
              )}
            </div>
          </li>
        )}
      </ol>
    </div>
  );
};
