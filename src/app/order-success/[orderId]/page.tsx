"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { notFound, useParams } from "next/navigation";
import { motion, useReducedMotion } from "framer-motion";
import { CheckCircle2, Clock, MapPin, CreditCard, Package, ArrowRight } from "lucide-react";
import { Order } from "@/types";
import { useAuth } from "@/context/AuthContext";
import { orderRepository } from "@/lib/repositories/orderRepository";
import { AuthGuard } from "@/components/auth/AuthGuard";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { Button } from "@/components/ui/Button";
import { Skeleton } from "@/components/ui/Skeleton";
import { formatINR } from "@/lib/utils";

function OrderSuccessContent() {
  const params = useParams<{ orderId: string }>();
  const { user } = useAuth();
  const shouldReduceMotion = useReducedMotion();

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
      <div className="max-w-2xl space-y-5 py-6">
        <Skeleton className="h-48 w-full rounded-3xl" />
        <Skeleton className="h-40 w-full rounded-2xl" />
      </div>
    );
  }

  const isVerification = order.orderStatus === "payment_verification";
  const paymentMethodLabel =
    order.paymentMethod === "manual_upi"
      ? "Pay by UPI (manual)"
      : order.paymentMethod === "cashfree"
      ? "Cashfree"
      : order.paymentMethod === "cod"
      ? "Cash on Delivery"
      : "Razorpay";

  return (
    <div className="max-w-2xl space-y-6 py-4">
      <motion.div
        initial={shouldReduceMotion ? false : { opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.25 }}
        className="bg-surface rounded-3xl border border-border/80 shadow-soft-md p-6 sm:p-8 space-y-6"
      >
        {/* Status Hero */}
        <div className="text-center space-y-3">
          <motion.div
            initial={shouldReduceMotion ? false : { scale: 0.8, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            transition={{ type: "spring", stiffness: 320, damping: 22 }}
            className={`w-16 h-16 rounded-full mx-auto flex items-center justify-center ${
              isVerification
                ? "bg-status-warning-subtle text-status-warning"
                : "bg-status-success-subtle text-status-success"
            }`}
          >
            {isVerification ? (
              <Clock className="w-8 h-8" />
            ) : (
              <CheckCircle2 className="w-8 h-8" />
            )}
          </motion.div>

          <div className="flex justify-center">
            <StatusBadge status={order.orderStatus} />
          </div>

          <h1 className="text-h2 sm:text-display-sm font-bold text-text-primary">
            {isVerification ? "Payment under verification" : "Order confirmed!"}
          </h1>

          <p className="text-body-sm text-text-secondary max-w-md mx-auto leading-relaxed">
            {isVerification
              ? "We're verifying your UPI payment. Once confirmed — usually within a few hours — the artisan studio will begin preparing your order."
              : "Thank you for supporting independent Indian artisans. Your handcrafted pieces are being prepared for dispatch."}
          </p>
        </div>

        {/* Order Details Summary */}
        <div className="p-4 sm:p-5 rounded-2xl bg-surface-soft/70 border border-border/70 grid grid-cols-1 sm:grid-cols-2 gap-4 text-body-sm">
          <div>
            <span className="text-caption text-text-muted block">Order Number</span>
            <span className="font-mono font-bold text-text-primary">
              {order.orderNumber}
            </span>
          </div>
          <div>
            <span className="text-caption text-text-muted block">
              {isVerification ? "Amount Submitted" : "Amount Paid"}
            </span>
            <span className="font-bold text-text-primary">
              {formatINR(order.totalPayable)}
            </span>
          </div>
          <div>
            <span className="text-caption text-text-muted flex items-center gap-1">
              <CreditCard className="w-3.5 h-3.5" /> Payment Method
            </span>
            <span className="font-medium text-text-primary">
              {paymentMethodLabel}
            </span>
            {order.paymentReference && (
              <span className="text-caption text-text-muted block font-mono">
                Ref: {order.paymentReference}
              </span>
            )}
          </div>
          <div>
            <span className="text-caption text-text-muted flex items-center gap-1">
              <MapPin className="w-3.5 h-3.5" /> Delivery Address
            </span>
            <span className="font-medium text-text-primary block">
              {order.shippingAddress.fullName}
            </span>
            <span className="text-caption text-text-secondary block">
              {order.shippingAddress.addressLine1}, {order.shippingAddress.city},{" "}
              {order.shippingAddress.state} - {order.shippingAddress.pincode}
            </span>
          </div>
        </div>

        {/* Action Buttons */}
        <div className="flex flex-col sm:flex-row gap-3 pt-1">
          <Link href="/account/orders" className="flex-1">
            <Button
              variant="primary"
              size="lg"
              fullWidth
              leftIcon={<Package className="w-4 h-4" />}
            >
              View my orders
            </Button>
          </Link>
          <Link href="/categories" className="flex-1">
            <Button
              variant="outline"
              size="lg"
              fullWidth
              rightIcon={<ArrowRight className="w-4 h-4" />}
            >
              Continue shopping
            </Button>
          </Link>
        </div>
      </motion.div>
    </div>
  );
}

export default function OrderSuccessPage() {
  return (
    <AuthGuard>
      <OrderSuccessContent />
    </AuthGuard>
  );
}
