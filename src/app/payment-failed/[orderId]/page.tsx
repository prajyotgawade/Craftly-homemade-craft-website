"use client";

import React, { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { notFound, useParams, useSearchParams } from "next/navigation";
import { XCircle, RotateCcw, CreditCard, HelpCircle } from "lucide-react";
import { Order } from "@/types";
import { useAuth } from "@/context/AuthContext";
import { orderRepository } from "@/lib/repositories/orderRepository";
import { AuthGuard } from "@/components/auth/AuthGuard";
import { Button } from "@/components/ui/Button";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { Skeleton } from "@/components/ui/Skeleton";
import { formatINR } from "@/lib/utils";

function PaymentFailedContent() {
  const params = useParams<{ orderId: string }>();
  const searchParams = useSearchParams();
  const { user } = useAuth();

  const reason = searchParams.get("reason");
  const isCancelled = reason === "cancelled";

  const [order, setOrder] = useState<Order | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isNotFound, setIsNotFound] = useState(false);

  useEffect(() => {
    let active = true;
    const orderId = params?.orderId;
    if (!orderId || !user) return;

    orderRepository
      .getOrderById(orderId)
      .then((found) => {
        if (!active) return;
        if (!found || found.userId !== user.id) {
          setIsNotFound(true);
        } else {
          setOrder(found);
        }
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });

    return () => {
      active = false;
    };
  }, [params?.orderId, user]);

  if (isNotFound) {
    notFound();
  }

  if (isLoading || !order) {
    return (
      <div className="max-w-xl space-y-5 py-6">
        <Skeleton className="h-64 w-full rounded-3xl" />
      </div>
    );
  }

  return (
    <div className="max-w-xl space-y-6 py-4">
      <div className="bg-surface rounded-3xl border border-border/80 shadow-soft-md p-6 sm:p-8 space-y-6 text-center">
        <div className="w-16 h-16 rounded-full bg-status-error-subtle text-status-error mx-auto flex items-center justify-center">
          <XCircle className="w-8 h-8" />
        </div>

        <div className="space-y-2">
          <div className="flex justify-center">
            <StatusBadge status={order.orderStatus} />
          </div>

          <h1 className="text-h2 font-bold text-text-primary">
            {isCancelled ? "Payment was cancelled" : "Payment could not be completed"}
          </h1>

          <p className="text-body-sm text-text-secondary leading-relaxed">
            {isCancelled
              ? "You cancelled the payment before it finished. Your shopping bag is still saved so you can retry whenever you're ready."
              : "No money was deducted, or if any amount was held by your bank it will be auto-refunded. Your bag items are safe and ready to retry."}
          </p>
        </div>

        <div className="p-4 rounded-2xl bg-surface-soft/80 border border-border/70 flex items-center justify-between text-body-sm">
          <div className="text-left">
            <span className="text-caption text-text-muted block">Order Number</span>
            <span className="font-mono font-semibold text-text-primary">
              {order.orderNumber}
            </span>
          </div>
          <div className="text-right">
            <span className="text-caption text-text-muted block">Amount</span>
            <span className="font-bold text-text-primary">
              {formatINR(order.totalPayable)}
            </span>
          </div>
        </div>

        <div className="space-y-3 pt-1">
          <Link href={`/checkout?step=payment&retryOrderId=${encodeURIComponent(order.id)}`} className="block">
            <Button
              variant="primary"
              size="lg"
              fullWidth
              leftIcon={<RotateCcw className="w-4 h-4" />}
            >
              Retry payment
            </Button>
          </Link>

          <Link href={`/checkout?step=payment&retryOrderId=${encodeURIComponent(order.id)}`} className="block">
            <Button
              variant="outline"
              size="lg"
              fullWidth
              leftIcon={<CreditCard className="w-4 h-4" />}
            >
              Choose another method
            </Button>
          </Link>

          <Link
            href="/account/help"
            className="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-4 text-caption font-medium text-text-secondary hover:text-primary transition-colors"
          >
            <HelpCircle className="w-4 h-4" />
            <span>Contact support</span>
          </Link>
        </div>
      </div>
    </div>
  );
}

export default function PaymentFailedPage() {
  return (
    <AuthGuard>
      <Suspense
        fallback={
          <div className="max-w-xl py-6">
            <Skeleton className="h-64 w-full rounded-3xl" />
          </div>
        }
      >
        <PaymentFailedContent />
      </Suspense>
    </AuthGuard>
  );
}
