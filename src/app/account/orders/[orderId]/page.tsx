"use client";

import React, { useState, useEffect, useCallback } from "react";
import Link from "next/link";
import dynamic from "next/dynamic";
import { notFound, useParams } from "next/navigation";
import {
  ArrowLeft,
  Truck,
  Copy,
  Check,
  ExternalLink,
  MapPin,
  CreditCard,
  HelpCircle,
  XCircle,
  Star,
  AlertCircle,
} from "lucide-react";
import { Order, OrderItem } from "@/types";
import { useAuth } from "@/context/AuthContext";
import {
  orderRepository,
  ORDERS_UPDATED_EVENT,
} from "@/lib/repositories/orderRepository";
import { productRepository } from "@/lib/repositories/productRepository";
import { canCancelOrder } from "@/lib/orderStatus";
import { AuthGuard } from "@/components/auth/AuthGuard";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { Skeleton } from "@/components/ui/Skeleton";
import { ProductImage } from "@/components/product/ProductImage";
import { OrderTimeline } from "@/components/orders/OrderTimeline";
import { CancelOrderModal } from "@/components/orders/CancelOrderModal";
import { OrderItemReviewModal } from "@/components/orders/OrderItemReviewModal";
import { useToast } from "@/components/ui/Toast";
import { formatINR } from "@/lib/utils";
import { isSupabaseMode } from "@/lib/config/dataMode";
import { shippingRepository } from "@/lib/repositories/shippingRepository";
import type { CustomerTrackingView } from "@/lib/actions/shippingActions";
import { buildTrackingUrl } from "@/lib/shipping/types";

// Dev-only status simulator: never loaded in production, and never in
// Supabase mode (the database order engine owns status transitions there).
const DevStatusSimulator =
  process.env.NODE_ENV !== "production" && !isSupabaseMode()
    ? dynamic(
        () =>
          import("@/components/orders/DevStatusSimulator").then(
            (m) => m.DevStatusSimulator
          ),
        { ssr: false }
      )
    : null;

/** "12 Dec 2026, 4:30 pm" from any parseable date; the raw text otherwise. */
function formatFriendlyDate(iso?: string | null): string {
  if (!iso) return "—";
  const parsed = Date.parse(iso);
  if (Number.isNaN(parsed)) return iso;
  return new Date(parsed).toLocaleString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

function OrderDetailContent() {
  const params = useParams<{ orderId: string }>();
  const { user } = useAuth();
  const { showToast } = useToast();

  const [order, setOrder] = useState<Order | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isNotFound, setIsNotFound] = useState(false);

  const [productSlugs, setProductSlugs] = useState<Record<string, string>>({});
  const [reviewedProductIds, setReviewedProductIds] = useState<Record<string, boolean>>({});
  const [copiedTracking, setCopiedTracking] = useState(false);

  // Carrier tracking details (Phase 8E): latest scan + ETD straight from
  // the shipments row (RLS restricts it to this customer's own order).
  const [carrier, setCarrier] = useState<CustomerTrackingView | null>(null);
  const trackedOrderId = order?.id;
  const trackedOrderStatus = order?.orderStatus;

  useEffect(() => {
    if (!trackedOrderId || !trackedOrderStatus) return;
    const trackable =
      trackedOrderStatus === "shipped" ||
      trackedOrderStatus === "out_for_delivery" ||
      trackedOrderStatus === "delivered";
    if (!trackable) {
      setCarrier(null);
      return;
    }
    let cancelled = false;
    shippingRepository
      .getCustomerTracking(trackedOrderId)
      .then((data) => {
        if (!cancelled) setCarrier(data);
      })
      .catch(() => {
        if (!cancelled) setCarrier(null);
      });
    return () => {
      cancelled = true;
    };
  }, [trackedOrderId, trackedOrderStatus]);

  const [isCancelOpen, setIsCancelOpen] = useState(false);
  const [reviewingItem, setReviewingItem] = useState<OrderItem | null>(null);

  const loadOrderData = useCallback(
    async (showSkeleton = true) => {
      const orderId = params?.orderId;
      if (!orderId || !user) return;
      if (showSkeleton) setIsLoading(true);
      setLoadError(null);

      try {
        const found = await orderRepository.getOrderById(orderId);
        if (!found || found.userId !== user.id) {
          setIsNotFound(true);
          return;
        }
        setOrder(found);

        // Resolve product slugs & whether user already reviewed items for this order
        const itemProductIds = Array.from(
          new Set(found.items.map((item) => item.productId))
        );
        const products =
          itemProductIds.length > 0
            ? await productRepository.getProductsByIds(itemProductIds)
            : [];
        const slugMap: Record<string, string> = {};
        products.forEach((prod) => {
          slugMap[prod.id] = prod.slug;
        });
        setProductSlugs(slugMap);

        if (found.orderStatus === "delivered") {
          const reviewChecks = await Promise.all(
            found.items.map((item) =>
              productRepository.getReviews(item.productId, { page: 1, limit: 50 })
            )
          );
          const reviewedMap: Record<string, boolean> = {};
          reviewChecks.forEach((res, idx) => {
            const pid = found.items[idx].productId;
            reviewedMap[pid] = res.reviews.some(
              (r) => r.userId === user.id && r.orderId === found.id
            );
          });
          setReviewedProductIds(reviewedMap);
        }
      } catch {
        setLoadError("Could not load this order right now. Please try again.");
      } finally {
        if (showSkeleton) setIsLoading(false);
      }
    },
    [params?.orderId, user]
  );

  useEffect(() => {
    loadOrderData(true);

    const handleUpdate = () => loadOrderData(false);
    const handleStorage = (e: StorageEvent) => {
      if (e.key === "craftly_orders_v1") loadOrderData(false);
    };

    window.addEventListener(ORDERS_UPDATED_EVENT, handleUpdate);
    window.addEventListener("storage", handleStorage);
    const pollMs = isSupabaseMode() ? 20000 : 4000;
    const interval = setInterval(() => {
      if (typeof document !== "undefined" && document.visibilityState !== "visible") {
        return;
      }
      void loadOrderData(false);
    }, pollMs);

    return () => {
      window.removeEventListener(ORDERS_UPDATED_EVENT, handleUpdate);
      window.removeEventListener("storage", handleStorage);
      clearInterval(interval);
    };
  }, [loadOrderData]);

  if (isNotFound) {
    notFound();
  }

  if (isLoading) {
    return (
      <div className="space-y-6 py-2">
        <Skeleton className="h-8 w-36" />
        <Skeleton className="h-24 w-full rounded-2xl" />
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-8 space-y-4">
            <Skeleton className="h-64 w-full rounded-2xl" />
            <Skeleton className="h-44 w-full rounded-2xl" />
          </div>
          <div className="lg:col-span-4 space-y-4">
            <Skeleton className="h-40 w-full rounded-2xl" />
            <Skeleton className="h-48 w-full rounded-2xl" />
          </div>
        </div>
      </div>
    );
  }

  if (loadError || !order) {
    return (
      <div className="p-6 rounded-2xl bg-surface border border-status-error/30 text-center space-y-3 my-4">
        <AlertCircle className="w-8 h-8 text-status-error mx-auto" />
        <p className="text-body-sm text-text-primary font-medium">
          {loadError || "Order not found."}
        </p>
        <Button variant="secondary" size="md" onClick={() => loadOrderData(true)}>
          Retry
        </Button>
      </div>
    );
  }

  const placedDateTime = new Date(order.createdAt).toLocaleString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });

  const paymentMethodLabel =
    order.paymentMethod === "manual_upi"
      ? "Pay by UPI (manual)"
      : order.paymentMethod === "cashfree"
      ? "Cashfree"
      : order.paymentMethod === "cod"
      ? "Cash on Delivery"
      : "Razorpay";

  const showTrackingCard =
    order.orderStatus === "shipped" ||
    order.orderStatus === "out_for_delivery" ||
    order.orderStatus === "delivered";

  const hasTrackingDetails = Boolean(
    order.tracking?.courier ||
      order.tracking?.trackingId ||
      carrier?.awb ||
      carrier?.lastActivity
  );

  const trackHref =
    order.tracking?.trackingUrl ||
    carrier?.trackingUrl ||
    (carrier?.awb ? buildTrackingUrl(carrier.awb) : "");

  const handleCopyTracking = async () => {
    if (!order.tracking?.trackingId) return;
    try {
      await navigator.clipboard.writeText(order.tracking.trackingId);
      setCopiedTracking(true);
      showToast({
        type: "success",
        title: "Tracking ID copied",
        description: order.tracking.trackingId,
      });
      setTimeout(() => setCopiedTracking(false), 2000);
    } catch {
      showToast({
        type: "error",
        title: "Copy failed",
        description: "Please copy the tracking ID manually.",
      });
    }
  };

  const handleConfirmCancel = async (reason: string) => {
    const updated = await orderRepository.updateOrderStatus(order.id, "cancelled", {
      reason,
    });
    setOrder(updated);
    showToast({
      type: "info",
      title: "Order cancelled",
      description:
        updated.paymentStatus === "refund_pending"
          ? "Your refund will be processed within 5–7 business days."
          : `Order #${updated.orderNumber} has been cancelled.`,
    });
  };

  const itemsMrpTotal = order.itemsTotal + (order.discount || 0);
  const canCancel = canCancelOrder(order.orderStatus);
  const isDelivered = order.orderStatus === "delivered";

  return (
    <div className="space-y-6 py-2 pb-10">
      {/* Back Link */}
      <div>
        <Link
          href="/account/orders"
          className="inline-flex items-center gap-1.5 min-h-[44px] text-caption font-medium text-text-secondary hover:text-text-primary transition-colors mb-1"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back to My Orders</span>
        </Link>

        {/* 1. Order Header */}
        <div className="p-5 sm:p-6 rounded-2xl bg-surface border border-border/80 shadow-soft-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2.5 flex-wrap">
              <h1 className="text-h2 sm:text-display-sm font-bold text-text-primary font-mono">
                #{order.orderNumber}
              </h1>
              <StatusBadge status={order.orderStatus} />
            </div>
            <p className="text-caption text-text-secondary">
              Placed on {placedDateTime} · {paymentMethodLabel}
            </p>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            {canCancel && (
              <Button
                type="button"
                variant="outline"
                size="md"
                onClick={() => setIsCancelOpen(true)}
                leftIcon={<XCircle className="w-4 h-4 text-status-error" />}
                className="border-status-error/40 text-status-error hover:bg-status-error-subtle"
              >
                Cancel order
              </Button>
            )}
            <Link
              href={`/account/help?orderNumber=${encodeURIComponent(order.orderNumber)}`}
            >
              <Button
                type="button"
                variant="secondary"
                size="md"
                leftIcon={<HelpCircle className="w-4 h-4 text-primary" />}
              >
                Need help?
              </Button>
            </Link>
          </div>
        </div>
      </div>

      {/* Main Two-Column Responsive Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Column: Timeline + Tracking + Items */}
        <div className="lg:col-span-8 space-y-6">
          {/* 2. Status Timeline */}
          <section
            aria-labelledby="timeline-heading"
            className="p-5 sm:p-6 rounded-2xl bg-surface border border-border/80 shadow-soft-xs space-y-4"
          >
            <h2 id="timeline-heading" className="text-h3 font-bold text-text-primary">
              Order Status
            </h2>
            <OrderTimeline order={order} />
          </section>

          {/* 3. Tracking Card (visible once shipped) */}
          {showTrackingCard && (
            <section
              aria-labelledby="tracking-heading"
              className="p-5 sm:p-6 rounded-2xl bg-surface border border-border/80 shadow-soft-xs space-y-4"
            >
              <div className="flex items-center gap-2">
                <Truck className="w-5 h-5 text-primary" aria-hidden="true" />
                <h2 id="tracking-heading" className="text-h3 font-bold text-text-primary">
                  Shipment Tracking
                </h2>
              </div>

              {hasTrackingDetails ? (
                <div className="space-y-4">
                  <div className="p-4 rounded-xl bg-surface-soft/80 border border-border/70 grid grid-cols-1 sm:grid-cols-2 gap-4 text-body-sm">
                    <div>
                      <span className="text-caption text-text-muted block">
                        Courier Partner
                      </span>
                      <span className="font-semibold text-text-primary">
                        {carrier?.courier || order.tracking.courier || "Express Courier"}
                      </span>
                      {(carrier?.estimatedDelivery ||
                        order.tracking.estimatedDelivery) && (
                        <span className="text-caption text-text-secondary block mt-0.5">
                          Estimated delivery:{" "}
                          {formatFriendlyDate(
                            carrier?.estimatedDelivery || order.tracking.estimatedDelivery
                          )}
                        </span>
                      )}
                    </div>

                    {order.tracking.trackingId && (
                      <div>
                        <span className="text-caption text-text-muted block">
                          Tracking ID
                        </span>
                        <div className="flex items-center gap-2 mt-0.5">
                          <span className="font-mono font-bold text-text-primary truncate">
                            {order.tracking.trackingId}
                          </span>
                          <button
                            type="button"
                            onClick={handleCopyTracking}
                            aria-label="Copy tracking ID"
                            className="min-w-[44px] min-h-[44px] -my-2 flex items-center justify-center rounded-xl text-text-secondary hover:text-primary hover:bg-surface transition-colors"
                          >
                            {copiedTracking ? (
                              <Check className="w-4 h-4 text-status-success" />
                            ) : (
                              <Copy className="w-4 h-4" />
                            )}
                          </button>
                        </div>
                      </div>
                    )}
                  </div>

                  {carrier?.lastActivity && (
                    <div className="p-3.5 rounded-xl bg-surface border border-border/70 text-caption">
                      <span className="text-text-muted block mb-0.5">
                        Latest update
                      </span>
                      <span className="font-medium text-text-primary">
                        {carrier.lastActivity}
                      </span>
                      <span className="block text-[11px] text-text-muted mt-0.5">
                        {formatFriendlyDate(carrier.lastActivityAt)}
                        {carrier.status ? ` · ${carrier.status}` : ""}
                      </span>
                    </div>
                  )}

                  {trackHref && (
                    <a
                      href={trackHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-block w-full sm:w-auto"
                    >
                      <Button
                        type="button"
                        variant="primary"
                        size="md"
                        rightIcon={<ExternalLink className="w-4 h-4" />}
                        className="w-full sm:w-auto"
                      >
                        Track shipment
                      </Button>
                    </a>
                  )}
                </div>
              ) : (
                <p className="text-body-sm text-text-secondary">
                  Tracking details will appear here once your order ships.
                </p>
              )}
            </section>
          )}

          {/* 4. Order Items (Snapshot) */}
          <section
            aria-labelledby="items-heading"
            className="p-5 sm:p-6 rounded-2xl bg-surface border border-border/80 shadow-soft-xs space-y-4"
          >
            <h2 id="items-heading" className="text-h3 font-bold text-text-primary">
              Items in this Order ({order.items.length})
            </h2>

            <div className="divide-y divide-border/60">
              {order.items.map((item) => {
                const productSlug = productSlugs[item.productId];
                const isReviewed = Boolean(reviewedProductIds[item.productId]);

                return (
                  <div
                    key={item.id}
                    className="py-4 first:pt-0 last:pb-0 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                  >
                    <div className="flex items-center gap-3.5 min-w-0">
                      <div className="w-16 h-20 rounded-xl overflow-hidden shrink-0 border border-border/60">
                        <ProductImage
                          imageKey={item.image}
                          title={item.title}
                          aspectRatio="4/5"
                          className="w-full h-full"
                        />
                      </div>

                      <div className="min-w-0">
                        {productSlug ? (
                          <Link
                            href={`/product/${productSlug}`}
                            className="text-body-sm sm:text-body font-semibold text-text-primary hover:text-primary transition-colors line-clamp-2"
                          >
                            {item.title}
                          </Link>
                        ) : (
                          <h3 className="text-body-sm sm:text-body font-semibold text-text-primary line-clamp-2">
                            {item.title}
                          </h3>
                        )}
                        <p className="text-caption text-text-muted truncate mt-0.5">
                          By {item.sellerName}
                        </p>
                        <p className="text-caption text-text-secondary mt-1">
                          Qty: <strong className="text-text-primary">{item.quantity}</strong> ·{" "}
                          {formatINR(item.unitPrice)} each
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0">
                      <span className="font-bold text-body-sm sm:text-body text-text-primary">
                        {formatINR(item.itemTotal)}
                      </span>

                      {isDelivered && (
                        isReviewed ? (
                          <Badge variant="success" size="md">
                            <Check className="w-3.5 h-3.5" />
                            Reviewed
                          </Badge>
                        ) : (
                          <Button
                            type="button"
                            variant="secondary"
                            size="md"
                            onClick={() => setReviewingItem(item)}
                            leftIcon={<Star className="w-3.5 h-3.5 text-secondary" />}
                          >
                            Rate &amp; review
                          </Button>
                        )
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          {/* Part 5: Dev-Only Status Simulator */}
          {DevStatusSimulator && (
            <DevStatusSimulator order={order} onUpdated={setOrder} />
          )}
        </div>

        {/* Right Column: Delivery Address + Payment Summary + Help */}
        <aside className="lg:col-span-4 space-y-6">
          {/* Delivery Address Snapshot */}
          <section
            aria-labelledby="address-heading"
            className="p-5 sm:p-6 rounded-2xl bg-surface border border-border/80 shadow-soft-xs space-y-3"
          >
            <div className="flex items-center gap-2">
              <MapPin className="w-4 h-4 text-primary" aria-hidden="true" />
              <h2 id="address-heading" className="text-h4 font-bold text-text-primary">
                Delivery Address
              </h2>
            </div>

            <div className="text-body-sm text-text-secondary space-y-1">
              <div className="flex items-center gap-2">
                <span className="font-semibold text-text-primary">
                  {order.shippingAddress.fullName}
                </span>
                <Badge variant="muted" size="sm" className="capitalize">
                  {order.shippingAddress.type}
                </Badge>
              </div>
              <p>{order.shippingAddress.addressLine1}</p>
              {order.shippingAddress.addressLine2 && (
                <p>{order.shippingAddress.addressLine2}</p>
              )}
              {order.shippingAddress.landmark && (
                <p className="text-caption text-text-muted">
                  Landmark: {order.shippingAddress.landmark}
                </p>
              )}
              <p className="font-medium text-text-primary">
                {order.shippingAddress.city}, {order.shippingAddress.state} —{" "}
                {order.shippingAddress.pincode}
              </p>
              <p className="text-caption text-text-muted pt-1">
                Phone: +91 {order.shippingAddress.phone}
              </p>
            </div>
          </section>

          {/* Payment Summary (never exposes commission or seller earnings) */}
          <section
            aria-labelledby="payment-heading"
            className="p-5 sm:p-6 rounded-2xl bg-surface border border-border/80 shadow-soft-xs space-y-4"
          >
            <div className="flex items-center gap-2 border-b border-border/60 pb-3">
              <CreditCard className="w-4 h-4 text-primary" aria-hidden="true" />
              <h2 id="payment-heading" className="text-h4 font-bold text-text-primary">
                Payment Summary
              </h2>
            </div>

            <div className="space-y-2.5 text-body-sm">
              <div className="flex justify-between text-text-secondary">
                <span>Items Total</span>
                <span className="text-text-primary font-medium">
                  {formatINR(itemsMrpTotal)}
                </span>
              </div>

              {order.discount > 0 && (
                <div className="flex justify-between text-status-success font-medium">
                  <span>Discount</span>
                  <span>- {formatINR(order.discount)}</span>
                </div>
              )}

              <div className="flex justify-between text-text-secondary">
                <span>Delivery Fee</span>
                <span>
                  {order.deliveryFee === 0 ? (
                    <Badge variant="success" size="sm">
                      Free
                    </Badge>
                  ) : (
                    formatINR(order.deliveryFee)
                  )}
                </span>
              </div>

              {order.platformFee > 0 && (
                <div className="flex justify-between text-text-secondary">
                  <span>Platform Fee</span>
                  <span>{formatINR(order.platformFee)}</span>
                </div>
              )}

              <div className="pt-2.5 border-t border-border flex justify-between font-bold text-text-primary text-body">
                <span>
                  {order.paymentStatus === "paid" ? "Total Paid" : "Total Payable"}
                </span>
                <span>{formatINR(order.totalPayable)}</span>
              </div>
            </div>

            <div className="pt-3 border-t border-border/60 space-y-1 text-caption text-text-secondary">
              <div className="flex justify-between gap-2">
                <span className="text-text-muted">Method</span>
                <span className="font-medium text-text-primary">{paymentMethodLabel}</span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-text-muted">Payment Status</span>
                <span className="font-semibold uppercase text-text-primary">
                  {order.paymentStatus.replace(/_/g, " ")}
                </span>
              </div>
              {order.paymentReference && (
                <div className="flex justify-between gap-2">
                  <span className="text-text-muted">Reference / UTR</span>
                  <span className="font-mono text-text-primary truncate">
                    {order.paymentReference}
                  </span>
                </div>
              )}
            </div>
          </section>

          {/* Help Card */}
          <div className="p-4 rounded-2xl bg-surface-soft border border-border/70 space-y-3">
            <p className="text-body-sm font-semibold text-text-primary">
              Need help with this order?
            </p>
            <Link
              href={`/account/help?orderNumber=${encodeURIComponent(order.orderNumber)}`}
              className="block"
            >
              <Button
                type="button"
                variant="outline"
                size="md"
                fullWidth
                leftIcon={<HelpCircle className="w-4 h-4 text-primary" />}
              >
                Get Order Support
              </Button>
            </Link>
          </div>
        </aside>
      </div>

      {/* Cancel Order Modal */}
      <CancelOrderModal
        isOpen={isCancelOpen}
        orderNumber={order.orderNumber}
        isPaidOrder={order.paymentStatus === "paid"}
        onClose={() => setIsCancelOpen(false)}
        onConfirmCancel={handleConfirmCancel}
      />

      {/* Verified Purchase Review Modal */}
      <OrderItemReviewModal
        isOpen={Boolean(reviewingItem)}
        orderId={order.id}
        item={reviewingItem}
        onClose={() => setReviewingItem(null)}
        onReviewed={(productId) =>
          setReviewedProductIds((prev) => ({ ...prev, [productId]: true }))
        }
      />
    </div>
  );
}

export default function OrderDetailPage() {
  return (
    <AuthGuard>
      <OrderDetailContent />
    </AuthGuard>
  );
}
