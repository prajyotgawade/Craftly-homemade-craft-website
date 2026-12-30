"use client";

import React, { useEffect, useState } from "react";
import { notFound, useParams, useRouter } from "next/navigation";
import { Order } from "@/types";
import { useAuth } from "@/context/AuthContext";
import { useCart } from "@/context/CartContext";
import { orderRepository } from "@/lib/repositories/orderRepository";
import { shouldClearCartForOrderStatus } from "@/lib/orderMath";
import { AuthGuard } from "@/components/auth/AuthGuard";
import { ManualUpiPaymentView } from "@/components/checkout/ManualUpiPaymentView";
import { Skeleton } from "@/components/ui/Skeleton";

const PENDING_CHECKOUT_KEY = "craftly_pending_checkout_v1";

function ManualUpiContent() {
  const params = useParams<{ orderId: string }>();
  const router = useRouter();
  const { user } = useAuth();
  const { clearCart } = useCart();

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
        } else if (found.orderStatus !== "pending_payment") {
          router.replace(`/order-success/${encodeURIComponent(found.id)}`);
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
  }, [params?.orderId, user, router]);

  if (isNotFound) {
    notFound();
  }

  if (isLoading || !order) {
    return (
      <div className="max-w-xl space-y-4 py-4">
        <Skeleton className="h-8 w-44" />
        <Skeleton className="h-[480px] w-full rounded-3xl" />
      </div>
    );
  }

  return (
    <ManualUpiPaymentView
      order={order}
      onVerificationSubmitted={(updatedOrder) => {
        if (shouldClearCartForOrderStatus(updatedOrder.orderStatus)) {
          clearCart();
        }
        try {
          sessionStorage.removeItem(PENDING_CHECKOUT_KEY);
        } catch {
          // ignore
        }
        router.replace(`/order-success/${encodeURIComponent(updatedOrder.id)}`);
      }}
    />
  );
}

export default function ManualUpiPage() {
  return (
    <AuthGuard>
      <ManualUpiContent />
    </AuthGuard>
  );
}
