"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  ArrowLeft,
  Copy,
  Check,
  MapPin,
  User,
  CreditCard,
  Truck,
  Printer,
  Package,
  Clock,
  ShieldCheck,
  RotateCcw,
  RefreshCw,
  AlertTriangle,
  ExternalLink,
} from "lucide-react";
import type { Order, OrderStatus } from "@/types";
import {
  loadPaymentAttemptAction,
  refundViaGatewayAction,
  recheckOrderPaymentAction,
} from "@/lib/actions/paymentActions";
import {
  INDIAN_COURIERS,
  canRefundPayment,
  canVerifyPayment,
  getAllowedOrderActions,
  type OrderActionConfig,
} from "@/types/admin";
import { useAdminUser } from "@/components/admin/AdminLayout";
import { ShippingPanel } from "@/components/admin/ShippingPanel";
import { adminRepository } from "@/lib/repositories/adminRepositories";
import { ORDERS_UPDATED_EVENT } from "@/lib/repositories/orderRepository";
import {
  AdminErrorState,
  AdminPageHeader,
  AdminSkeleton,
  PaymentStatusBadge,
} from "@/components/admin/AdminUI";
import { ORDER_STATUS_CONFIG, StatusBadge } from "@/components/ui/StatusBadge";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { Modal } from "@/components/ui/Modal";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { Input } from "@/components/ui/Input";
import { Textarea } from "@/components/ui/Textarea";
import { Select } from "@/components/ui/Select";
import { EmptyState } from "@/components/ui/EmptyState";
import { ProductImage } from "@/components/product/ProductImage";
import { useToast } from "@/components/ui/Toast";
import { formatINR, cn } from "@/lib/utils";

type DialogKind = "confirm" | "cancel" | "ship" | "verify" | "refund" | "gateway_refund" | null;

/** Latest gateway attempt of an order, as shown in the payment card. */
interface GatewayAttemptSummary {
  provider: string;
  providerPaymentId: string | null;
  status: string;
  amountPaise: number;
}

const PAYMENT_METHOD_LABELS: Record<string, string> = {
  razorpay: "Razorpay",
  cashfree: "Cashfree",
  manual_upi: "Manual UPI",
  cod: "Cash on delivery",
};

function formatDateTime(iso?: string): string {
  if (!iso) return "—";
  return new Date(iso).toLocaleString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

function isUploadedImage(src: string): boolean {
  return src.startsWith("data:") || src.startsWith("http") || src.startsWith("blob:");
}

const ItemThumb: React.FC<{ item: Order["items"][number] }> = ({ item }) => {
  if (isUploadedImage(item.image)) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={item.image}
        alt=""
        className="w-14 h-14 rounded-xl object-cover border border-border shrink-0"
      />
    );
  }
  return (
    <ProductImage
      imageKey={item.image}
      title={item.title}
      aspectRatio="1/1"
      className="w-14 h-14 rounded-xl shrink-0"
    />
  );
};

const CopyButton: React.FC<{ value: string; label: string }> = ({ value, label }) => {
  const { showToast } = useToast();
  const [copied, setCopied] = useState(false);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      showToast({ type: "success", title: `${label} copied` });
      setTimeout(() => setCopied(false), 1600);
    } catch {
      showToast({ type: "error", title: "Could not copy", description: "Copy it manually." });
    }
  };

  return (
    <button
      type="button"
      onClick={copy}
      aria-label={`Copy ${label}`}
      className="inline-flex items-center justify-center w-8 h-8 rounded-lg text-text-secondary hover:bg-surface-soft hover:text-primary shrink-0"
    >
      {copied ? <Check className="w-4 h-4 text-status-success" /> : <Copy className="w-4 h-4" />}
    </button>
  );
};

export default function AdminOrderDetailPage() {
  const params = useParams<{ orderId: string }>();
  const orderId = params?.orderId;
  const adminUser = useAdminUser();
  const { showToast } = useToast();

  const [order, setOrder] = useState<Order | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [dialog, setDialog] = useState<DialogKind>(null);
  const [pendingAction, setPendingAction] = useState<OrderActionConfig | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [reason, setReason] = useState("");
  const [utr, setUtr] = useState("");
  const [courier, setCourier] = useState(INDIAN_COURIERS[0].name);
  const [trackingId, setTrackingId] = useState("");
  const [trackingUrl, setTrackingUrl] = useState("");

  // Gateway payment attempt (Phase 8D): shown in the payment card and the
  // entry point for reconciliation / gateway refunds.
  const [gatewayAttempt, setGatewayAttempt] = useState<GatewayAttemptSummary | null>(null);
  const [isRechecking, setIsRechecking] = useState(false);
  const [isGatewayRefunding, setIsGatewayRefunding] = useState(false);

  const loadGatewayAttempt = useCallback(async () => {
    if (!orderId) return;
    try {
      const result = await loadPaymentAttemptAction(orderId);
      setGatewayAttempt(result.ok ? result.data : null);
    } catch {
      setGatewayAttempt(null);
    }
  }, [orderId]);

  useEffect(() => {
    void loadGatewayAttempt();
  }, [loadGatewayAttempt]);

  const load = useCallback(async () => {
    if (!orderId) return;
    setIsLoading(true);
    setError(null);
    try {
      const result = await adminRepository.getOrder(
        adminUser.role,
        adminUser.sellerId,
        orderId
      );
      setOrder(result);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Could not load the order.");
    } finally {
      setIsLoading(false);
    }
  }, [adminUser.role, adminUser.sellerId, orderId]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    const refresh = () => void load();
    window.addEventListener(ORDERS_UPDATED_EVENT, refresh);
    return () => window.removeEventListener(ORDERS_UPDATED_EVENT, refresh);
  }, [load]);

  const actions = useMemo(
    () => (order ? getAllowedOrderActions(order, adminUser.role, adminUser.sellerId) : []),
    [order, adminUser.role, adminUser.sellerId]
  );

  const suggestedTrackingUrl = useMemo(() => {
    const option = INDIAN_COURIERS.find((item) => item.name === courier);
    if (!option?.trackingUrlPattern || !trackingId.trim()) return "";
    return option.trackingUrlPattern.replace("{trackingId}", encodeURIComponent(trackingId.trim()));
  }, [courier, trackingId]);

  const openAction = (action: OrderActionConfig) => {
    setPendingAction(action);
    setReason("");
    setUtr("");
    if (action.requiresInput === "tracking") {
      setTrackingId("");
      setTrackingUrl("");
      setDialog("ship");
    } else if (action.requiresInput === "reason") {
      setDialog("cancel");
    } else if (action.requiresInput === "utr") {
      setDialog("verify");
    } else {
      setDialog("confirm");
    }
  };

  const applyOptimistic = (next: Order) => {
    const previous = order;
    setOrder(next);
    return previous;
  };

  const runStatusUpdate = async (nextStatus: OrderStatus) => {
    if (!order) return;
    const previous = applyOptimistic({
      ...order,
      orderStatus: nextStatus,
      statusHistory: [
        ...order.statusHistory,
        { status: nextStatus, timestamp: new Date().toISOString() },
      ],
      updatedAt: new Date().toISOString(),
    });
    setIsSubmitting(true);
    try {
      const updated = await adminRepository.updateOrderStatus(
        adminUser.role,
        adminUser.sellerId,
        order.id,
        nextStatus,
        { reason: reason.trim() || undefined }
      );
      setOrder(updated);
      setDialog(null);
      showToast({
        type: "success",
        title: "Order updated",
        description: `Status changed to ${ORDER_STATUS_CONFIG[nextStatus].label}.`,
      });
    } catch (updateError) {
      setOrder(previous);
      showToast({
        type: "error",
        title: "Update failed",
        description:
          updateError instanceof Error ? updateError.message : "Please try again.",
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const confirmAction = async () => {
    if (!order || !pendingAction) return;
    if (pendingAction.action === "cancelled") {
      await runStatusUpdate("cancelled");
    } else {
      await runStatusUpdate(pendingAction.action);
    }
  };

  const submitVerify = async () => {
    if (!order) return;
    if (!utr.trim()) {
      showToast({ type: "warning", title: "UTR required", description: "Enter the payment reference." });
      return;
    }
    setIsSubmitting(true);
    const previous = applyOptimistic({
      ...order,
      orderStatus: "confirmed",
      paymentStatus: "paid",
      paymentReference: utr.trim(),
      statusHistory: [
        ...order.statusHistory,
        { status: "confirmed", timestamp: new Date().toISOString() },
      ],
    });
    try {
      const updated = await adminRepository.verifyPayment(
        adminUser.role,
        adminUser.sellerId,
        order.id,
        utr
      );
      setOrder(updated);
      setDialog(null);
      showToast({ type: "success", title: "Payment verified", description: "Order confirmed." });
    } catch (verifyError) {
      setOrder(previous);
      showToast({
        type: "error",
        title: "Could not verify payment",
        description: verifyError instanceof Error ? verifyError.message : "Try again.",
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const submitShip = async () => {
    if (!order) return;
    if (!trackingId.trim()) {
      showToast({ type: "warning", title: "Tracking ID required" });
      return;
    }
    setIsSubmitting(true);
    const now = new Date().toISOString();
    const previous = applyOptimistic({
      ...order,
      orderStatus: "shipped",
      tracking: {
        ...order.tracking,
        courier,
        trackingId: trackingId.trim(),
        trackingUrl: trackingUrl.trim() || suggestedTrackingUrl || undefined,
      },
      statusHistory: [...order.statusHistory, { status: "shipped", timestamp: now }],
      updatedAt: now,
    });
    try {
      const updated = await adminRepository.shipOrder(
        adminUser.role,
        adminUser.sellerId,
        order.id,
        courier,
        trackingId,
        trackingUrl.trim() || suggestedTrackingUrl || undefined
      );
      setOrder(updated);
      setDialog(null);
      showToast({
        type: "success",
        title: "Order shipped",
        description: `${courier} · ${trackingId.trim()}`,
      });
    } catch (shipError) {
      setOrder(previous);
      showToast({
        type: "error",
        title: "Could not ship order",
        description: shipError instanceof Error ? shipError.message : "Try again.",
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const submitRefund = async () => {
    if (!order) return;
    if (!reason.trim()) {
      showToast({ type: "warning", title: "Refund reason required" });
      return;
    }
    setIsSubmitting(true);
    const previous = applyOptimistic({ ...order, paymentStatus: "refunded" });
    try {
      const updated = await adminRepository.refundPayment(
        adminUser.role,
        adminUser.sellerId,
        order.id,
        reason
      );
      setOrder(updated);
      setDialog(null);
      showToast({ type: "success", title: "Refund marked processed" });
    } catch (refundError) {
      setOrder(previous);
      showToast({
        type: "error",
        title: "Could not process refund",
        description: refundError instanceof Error ? refundError.message : "Try again.",
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  /**
   * Reconciliation: asks Razorpay/Cashfree what actually happened and lets
   * the SQL engine apply it (idempotent, never downgrades a paid order).
   */
  const recheckGatewayPayment = async () => {
    if (!order) return;
    setIsRechecking(true);
    try {
      const result = await recheckOrderPaymentAction(order.id);
      if (!result.ok) throw new Error(result.message);

      const { paymentStatus, applied, reason: outcome } = result.data;
      if (paymentStatus === "paid") {
        showToast({
          type: "success",
          title: "Payment confirmed",
          description: applied
            ? "The gateway reports this order as paid; the order is now confirmed."
            : "This order was already marked as paid.",
        });
      } else if (paymentStatus === "failed") {
        showToast({
          type: "warning",
          title: "Payment failed",
          description: "The gateway reports this payment as failed.",
        });
      } else if (outcome === "still_pending" || outcome === "no_payment_attempt") {
        showToast({
          type: "info",
          title: "No change yet",
          description: "The gateway has not confirmed a payment for this order.",
        });
      } else {
        showToast({
          type: "info",
          title: "Status unchanged",
          description: `Payment status: ${paymentStatus}.`,
        });
      }

      await Promise.all([load(), loadGatewayAttempt()]);
    } catch (recheckError) {
      showToast({
        type: "error",
        title: "Could not re-check payment",
        description:
          recheckError instanceof Error ? recheckError.message : "Try again.",
      });
    } finally {
      setIsRechecking(false);
    }
  };

  const submitGatewayRefund = async () => {
    if (!order) return;
    if (!reason.trim()) {
      showToast({ type: "warning", title: "Refund reason required" });
      return;
    }
    setIsGatewayRefunding(true);
    try {
      const result = await refundViaGatewayAction(order.id, reason.trim());
      if (!result.ok) throw new Error(result.message);

      showToast({
        type: "success",
        title: "Refund initiated at the gateway",
        description: `Refund ${result.data.refundId} · ${formatINR(
          Math.round(result.data.amountPaise / 100)
        )}. The webhook confirms it automatically.`,
      });
      setDialog(null);
      setReason("");
      await Promise.all([load(), loadGatewayAttempt()]);
    } catch (refundError) {
      showToast({
        type: "error",
        title: "Could not refund at the gateway",
        description:
          refundError instanceof Error ? refundError.message : "Try again.",
      });
    } finally {
      setIsGatewayRefunding(false);
    }
  };

  if (isLoading) {
    return (
      <div className="space-y-4">
        <AdminSkeleton rows={1} />
        <AdminSkeleton rows={4} />
      </div>
    );
  }
  if (error) {
    return <AdminErrorState message={error} onRetry={() => void load()} />;
  }

  if (!order) {
    return (
      <div>
        <AdminPageHeader title="Order not found" backHref="/admin/orders" />
        <EmptyState
          icon={<Package className="w-10 h-10" />}
          title="Order unavailable"
          description="This order does not exist, or it does not contain any of your products."
          actionLabel="Back to orders"
          onAction={() => window.location.assign("/admin/orders")}
        />
      </div>
    );
  }

  const customer = {
    name: order.customerName || order.shippingAddress.fullName,
    email: order.customerEmail || "",
    phone: order.customerPhone || order.shippingAddress.phone,
  };
  const address = order.shippingAddress;
  const addressText = [
    address.addressLine1,
    address.addressLine2,
    address.landmark,
    `${address.city}, ${address.state} ${address.pincode}`,
  ]
    .filter(Boolean)
    .join(", ");

  return (
    <div>
      <style>{`
        @media print {
          body * { visibility: hidden; }
          #packing-slip, #packing-slip * { visibility: visible; }
          #packing-slip { position: absolute; left: 0; top: 0; width: 100%; padding: 24px; }
          .no-print { display: none !important; }
        }
      `}</style>

      <div className="no-print">
        <AdminPageHeader
          title={order.orderNumber}
          description={`Placed ${formatDateTime(order.createdAt)} · ${PAYMENT_METHOD_LABELS[order.paymentMethod] || order.paymentMethod}`}
          backHref="/admin/orders"
          actions={
            <>
              <Button
                variant="secondary"
                size="sm"
                leftIcon={<Printer className="w-4 h-4" />}
                onClick={() => window.print()}
              >
                Packing slip
              </Button>
              <StatusBadge status={order.orderStatus} />
            </>
          }
        />

        <div className="grid gap-5 xl:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)]">
          <div className="space-y-5 min-w-0">
            <Card className="p-5">
              <h3 className="text-h3 font-semibold text-text-primary mb-3">
                Items {adminUser.role === "seller" && "(your products)"}
              </h3>
              <div className="space-y-3">
                {order.items.map((item) => (
                  <div key={item.id} className="flex gap-3">
                    <ItemThumb item={item} />
                    <div className="flex-1 min-w-0">
                      <p className="text-body-sm font-semibold text-text-primary">{item.title}</p>
                      <p className="text-caption text-text-secondary">
                        {formatINR(item.unitPrice)} × {item.quantity}
                      </p>
                      <p className="text-[11px] text-text-muted">
                        Seller: {item.sellerName} · Commission {formatINR(item.platformCommission)}
                      </p>
                    </div>
                    <p className="text-body-sm font-semibold text-text-primary tabular-nums">
                      {formatINR(item.itemTotal)}
                    </p>
                  </div>
                ))}
              </div>

              <dl className="mt-5 pt-4 border-t border-border space-y-2 text-caption">
                <div className="flex justify-between">
                  <dt className="text-text-secondary">Items subtotal</dt>
                  <dd className="font-semibold text-text-primary">{formatINR(order.itemsTotal)}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-text-secondary">Discount</dt>
                  <dd className="font-semibold text-status-success">−{formatINR(order.discount)}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-text-secondary">Delivery</dt>
                  <dd className="font-semibold text-text-primary">
                    {order.deliveryFee === 0 ? "Free" : formatINR(order.deliveryFee)}
                  </dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-text-secondary">Platform fee</dt>
                  <dd className="font-semibold text-text-primary">{formatINR(order.platformFee)}</dd>
                </div>
                <div className="flex justify-between pt-2 border-t border-border">
                  <dt className="font-semibold text-text-primary">
                    {adminUser.role === "seller" ? "Customer paid (full order)" : "Order total"}
                  </dt>
                  <dd className="font-bold text-text-primary">{formatINR(order.totalPayable)}</dd>
                </div>
                <div className="flex justify-between text-[11px] text-text-muted">
                  <dt>Commission ({Math.round(order.commissionRate * 100)}%)</dt>
                  <dd>{formatINR(order.commissionAmount)}</dd>
                </div>
                <div className="flex justify-between text-[11px] text-text-muted">
                  <dt>{adminUser.role === "seller" ? "Your earning" : "Seller earning"}</dt>
                  <dd className="font-semibold text-status-success">
                    {formatINR(order.sellerEarning)}
                  </dd>
                </div>
              </dl>
            </Card>

            <Card className="p-5">
              <h3 className="text-h3 font-semibold text-text-primary mb-3">Order timeline</h3>
              <ol className="space-y-3">
                {order.statusHistory.map((entry, index) => (
                  <li key={`${entry.status}-${entry.timestamp}-${index}`} className="flex gap-3">
                    <span
                      className={cn(
                        "mt-1 w-2.5 h-2.5 rounded-full shrink-0",
                        index === order.statusHistory.length - 1
                          ? "bg-primary"
                          : "bg-border"
                      )}
                      aria-hidden="true"
                    />
                    <div className="min-w-0">
                      <p className="text-body-sm font-medium text-text-primary">
                        {ORDER_STATUS_CONFIG[entry.status]?.label || entry.status}
                      </p>
                      <p className="text-[11px] text-text-muted">{formatDateTime(entry.timestamp)}</p>
                      {entry.note && (
                        <p className="text-caption text-text-secondary mt-0.5">{entry.note}</p>
                      )}
                    </div>
                  </li>
                ))}
              </ol>
            </Card>
          </div>

          <div className="space-y-5">
            <Card className="p-5 space-y-4">
              <h3 className="text-h3 font-semibold text-text-primary">Next actions</h3>
              {actions.length === 0 ? (
                <p className="text-caption text-text-secondary">
                  No further actions are available for this order.
                </p>
              ) : (
                <div className="flex flex-col gap-2">
                  {actions.map((action) => (
                    <Button
                      key={`${action.action}-${action.label}`}
                      variant={action.variant}
                      size="md"
                      fullWidth
                      onClick={() => openAction(action)}
                    >
                      {action.label}
                    </Button>
                  ))}
                </div>
              )}

              {canVerifyPayment(order, adminUser.role) && (
                <Button
                  variant="secondary"
                  size="md"
                  fullWidth
                  leftIcon={<ShieldCheck className="w-4 h-4" />}
                  onClick={() => {
                    setPendingAction(null);
                    setUtr(order.paymentReference || "");
                    setDialog("verify");
                  }}
                >
                  Verify UPI payment
                </Button>
              )}

              {canRefundPayment(order, adminUser.role) && (
                <Button
                  variant="outline"
                  size="md"
                  fullWidth
                  leftIcon={<RotateCcw className="w-4 h-4" />}
                  onClick={() => {
                    setReason("");
                    setDialog("refund");
                  }}
                >
                  Mark refund processed
                </Button>
              )}
            </Card>

            {order && (
              <ShippingPanel
                order={order}
                role={adminUser.role === "seller" ? "seller" : "admin"}
                sellerId={adminUser.sellerId}
                onOrderUpdated={(updated) => setOrder(updated)}
                onShipManually={() => {
                  setTrackingId("");
                  setTrackingUrl("");
                  setDialog("ship");
                }}
              />
            )}

            <Card className="p-5 space-y-3">
              <h3 className="text-h3 font-semibold text-text-primary flex items-center gap-2">
                <CreditCard className="w-4 h-4 text-text-secondary" aria-hidden="true" />
                Payment
              </h3>
              <div className="flex items-center justify-between gap-2">
                <span className="text-caption text-text-secondary">Method</span>
                <span className="text-caption font-semibold text-text-primary">
                  {PAYMENT_METHOD_LABELS[order.paymentMethod] || order.paymentMethod}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-caption text-text-secondary">Status</span>
                <PaymentStatusBadge status={order.paymentStatus} />
              </div>
              {order.paymentReference && (
                <div className="flex items-center justify-between gap-2">
                  <span className="text-caption text-text-secondary">UTR / reference</span>
                  <span className="flex items-center gap-1 min-w-0">
                    <code className="text-caption text-text-primary truncate">
                      {order.paymentReference}
                    </code>
                    <CopyButton value={order.paymentReference} label="payment reference" />
                  </span>
                </div>
              )}

              {gatewayAttempt && (
                <>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-caption text-text-secondary">Gateway</span>
                    <span className="text-caption font-semibold text-text-primary capitalize">
                      {gatewayAttempt.provider}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-caption text-text-secondary">Payment ID</span>
                    <span className="flex items-center gap-1 min-w-0">
                      <code className="text-caption text-text-primary truncate">
                        {gatewayAttempt.providerPaymentId || "—"}
                      </code>
                      {gatewayAttempt.providerPaymentId && (
                        <CopyButton
                          value={gatewayAttempt.providerPaymentId}
                          label="gateway payment id"
                        />
                      )}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-caption text-text-secondary">Gateway status</span>
                    <span className="text-caption font-semibold text-text-primary capitalize">
                      {gatewayAttempt.status.replace("_", " ")}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-caption text-text-secondary">Charged</span>
                    <span className="text-caption font-semibold text-text-primary">
                      {formatINR(Math.round(gatewayAttempt.amountPaise / 100))}
                    </span>
                  </div>
                </>
              )}

              {gatewayAttempt && adminUser.role === "admin" && (
                <div className="pt-2 border-t border-border space-y-2">
                  <Button
                    variant="secondary"
                    size="md"
                    fullWidth
                    isLoading={isRechecking}
                    leftIcon={<RefreshCw className="w-4 h-4" />}
                    onClick={() => void recheckGatewayPayment()}
                  >
                    Re-check payment status
                  </Button>
                  {(order.paymentStatus === "paid" ||
                    order.paymentStatus === "refund_pending") && (
                    <Button
                      variant="outline"
                      size="md"
                      fullWidth
                      leftIcon={<RotateCcw className="w-4 h-4" />}
                      onClick={() => {
                        setReason("");
                        setDialog("gateway_refund");
                      }}
                    >
                      Refund via gateway
                    </Button>
                  )}
                  <p className="text-[11px] text-text-muted">
                    Re-checking asks {gatewayAttempt.provider} directly and never
                    downgrades a confirmed payment.
                  </p>
                </div>
              )}

              {order.orderStatus === "cancelled" && order.cancellationReason && (
                <div className="rounded-xl bg-status-error-subtle p-3">
                  <p className="text-[11px] font-semibold text-status-error">Cancellation reason</p>
                  <p className="text-caption text-text-secondary">{order.cancellationReason}</p>
                </div>
              )}
            </Card>

            <Card className="p-5 space-y-3">
              <h3 className="text-h3 font-semibold text-text-primary flex items-center gap-2">
                <User className="w-4 h-4 text-text-secondary" aria-hidden="true" />
                Customer
              </h3>
              <div className="flex items-center justify-between gap-2">
                <span className="text-body-sm font-medium text-text-primary">{customer.name}</span>
                <CopyButton value={customer.name} label="customer name" />
              </div>
              {customer.email && (
                <div className="flex items-center justify-between gap-2">
                  <span className="text-caption text-text-secondary truncate">{customer.email}</span>
                  <CopyButton value={customer.email} label="customer email" />
                </div>
              )}
              <div className="flex items-center justify-between gap-2">
                <span className="text-caption text-text-secondary">{customer.phone}</span>
                <CopyButton value={customer.phone} label="customer phone" />
              </div>
              <div className="pt-2 border-t border-border">
                <p className="text-caption font-semibold text-text-primary flex items-center gap-1.5">
                  <MapPin className="w-4 h-4 text-text-secondary" aria-hidden="true" />
                  Shipping address
                </p>
                <p className="mt-1 text-caption text-text-secondary leading-relaxed">{addressText}</p>
                <div className="mt-1 flex justify-end">
                  <CopyButton value={addressText} label="shipping address" />
                </div>
              </div>
            </Card>

            {order.tracking.trackingId && (
              <Card className="p-5 space-y-2">
                <h3 className="text-h3 font-semibold text-text-primary">Tracking</h3>
                <p className="text-caption text-text-secondary">
                  {order.tracking.courier} · {order.tracking.trackingId}
                </p>
                {order.tracking.estimatedDelivery && (
                  <p className="text-[11px] text-text-muted">
                    Estimated delivery {formatDateTime(order.tracking.estimatedDelivery)}
                  </p>
                )}
                {order.tracking.trackingUrl && (
                  <a
                    href={order.tracking.trackingUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 text-caption font-semibold text-primary hover:underline"
                  >
                    Track shipment <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                )}
              </Card>
            )}
          </div>
        </div>
      </div>

      {/* Printable packing slip */}
      <section id="packing-slip" className="hidden print:block text-black bg-white">
        <div className="flex items-start justify-between border-b border-black pb-4 mb-4">
          <div>
            <p className="text-2xl font-bold">Craftly</p>
            <p className="text-xs">Handcrafted in India · craftly.in</p>
          </div>
          <div className="text-right text-xs">
            <p className="font-bold text-base">PACKING SLIP</p>
            <p>{order.orderNumber}</p>
            <p>{formatDateTime(order.createdAt)}</p>
          </div>
        </div>
        <div className="mb-4 text-xs">
          <p className="font-bold">Ship to</p>
          <p>{customer.name}</p>
          <p>{addressText}</p>
          <p>{customer.phone}</p>
        </div>
        <table className="w-full text-xs border-collapse">
          <thead>
            <tr className="border-b border-black text-left">
              <th className="py-1">Item</th>
              <th className="py-1">Seller</th>
              <th className="py-1 text-right">Qty</th>
            </tr>
          </thead>
          <tbody>
            {order.items.map((item) => (
              <tr key={item.id} className="border-b border-gray-300">
                <td className="py-1.5">{item.title}</td>
                <td className="py-1.5">{item.sellerName}</td>
                <td className="py-1.5 text-right">{item.quantity}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="mt-6 text-[10px] text-gray-600">
          Thank you for supporting independent Indian artisans. Please inspect your
          handcrafted pieces on delivery.
        </p>
      </section>

      <ConfirmDialog
        isOpen={dialog === "confirm"}
        onClose={() => setDialog(null)}
        onConfirm={confirmAction}
        title={pendingAction?.label || "Confirm action"}
        description={pendingAction?.confirmationMessage}
        confirmLabel={pendingAction?.label || "Confirm"}
        isLoading={isSubmitting}
      />

      <Modal
        isOpen={dialog === "cancel"}
        onClose={() => setDialog(null)}
        title="Cancel order"
        description="This notifies the customer. A refund may be required if payment was received."
      >
        <div className="space-y-4">
          <Textarea
            label="Cancellation reason"
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            rows={3}
            placeholder="e.g. Customer requested cancellation"
            required
          />
          <div className="flex gap-2">
            <Button variant="outline" size="md" fullWidth onClick={() => setDialog(null)}>
              Keep order
            </Button>
            <Button
              variant="primary"
              size="md"
              fullWidth
              isLoading={isSubmitting}
              onClick={() => void confirmAction()}
              className="bg-status-error hover:bg-status-error/90"
            >
              Cancel order
            </Button>
          </div>
        </div>
      </Modal>

      <Modal
        isOpen={dialog === "verify"}
        onClose={() => setDialog(null)}
        title="Verify UPI payment"
        description="Enter the UTR / reference from the bank statement before confirming."
      >
        <div className="space-y-4">
          <Input
            label="UTR / payment reference"
            value={utr}
            onChange={(event) => setUtr(event.target.value)}
            placeholder="e.g. 423891027364"
            required
          />
          <div className="flex gap-2">
            <Button variant="outline" size="md" fullWidth onClick={() => setDialog(null)}>
              Cancel
            </Button>
            <Button variant="primary" size="md" fullWidth isLoading={isSubmitting} onClick={() => void submitVerify()}>
              Confirm payment
            </Button>
          </div>
        </div>
      </Modal>

      <Modal
        isOpen={dialog === "ship"}
        onClose={() => setDialog(null)}
        title="Ship order"
        description="Choose the courier and enter the tracking ID. The customer is notified automatically."
      >
        <div className="space-y-4">
          <Select
            label="Courier"
            options={INDIAN_COURIERS.map((item) => ({ value: item.name, label: item.name }))}
            value={courier}
            onChange={(event) => setCourier(event.target.value)}
            required
          />
          <Input
            label="Tracking ID"
            value={trackingId}
            onChange={(event) => setTrackingId(event.target.value)}
            placeholder="e.g. BLU-891024501"
            required
          />
          <Input
            label="Tracking URL"
            value={trackingUrl}
            onChange={(event) => setTrackingUrl(event.target.value)}
            placeholder="Auto-suggested from courier + tracking ID"
            helperText={
              suggestedTrackingUrl
                ? "Suggestion available — leave blank to use it."
                : "Optional. Add a courier tracking link."
            }
          />
          {suggestedTrackingUrl && !trackingUrl && (
            <button
              type="button"
              onClick={() => setTrackingUrl(suggestedTrackingUrl)}
              className="text-caption font-semibold text-primary hover:underline text-left break-all"
            >
              Use suggested URL: {suggestedTrackingUrl}
            </button>
          )}
          <div className="flex gap-2">
            <Button variant="outline" size="md" fullWidth onClick={() => setDialog(null)}>
              Cancel
            </Button>
            <Button variant="primary" size="md" fullWidth isLoading={isSubmitting} onClick={() => void submitShip()}>
              Mark shipped
            </Button>
          </div>
        </div>
      </Modal>

      <Modal
        isOpen={dialog === "refund"}
        onClose={() => setDialog(null)}
        title="Mark refund processed"
        description="Only do this after the refund has been initiated with the payment provider."
      >
        <div className="space-y-4">
          <Textarea
            label="Refund note / reference"
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            rows={3}
            placeholder="e.g. Refunded via Razorpay, reference rfnd_123"
            required
          />
          <div className="flex gap-2">
            <Button variant="outline" size="md" fullWidth onClick={() => setDialog(null)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              size="md"
              fullWidth
              isLoading={isSubmitting}
              onClick={() => void submitRefund()}
            >
              Mark refunded
            </Button>
          </div>
        </div>
      </Modal>

      <Modal
        isOpen={dialog === "gateway_refund"}
        onClose={() => setDialog(null)}
        title="Refund via gateway"
        description={`Full refund of ${formatINR(
          order ? Math.round((gatewayAttempt?.amountPaise ?? 0) / 100) : 0
        )} is sent to ${
          gatewayAttempt?.provider === "cashfree" ? "Cashfree" : "Razorpay"
        }. This cannot be undone.`}
      >
        <div className="space-y-4">
          <Textarea
            label="Refund reason"
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            rows={3}
            placeholder="e.g. Customer returned the order"
            required
          />
          <div className="flex gap-2">
            <Button variant="outline" size="md" fullWidth onClick={() => setDialog(null)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              size="md"
              fullWidth
              isLoading={isGatewayRefunding}
              onClick={() => void submitGatewayRefund()}
              className="bg-status-error hover:bg-status-error/90"
            >
              Refund at gateway
            </Button>
          </div>
        </div>
      </Modal>

      {adminUser.role === "seller" && (
        <div className="no-print mt-4 flex items-start gap-2 rounded-xl bg-surface-soft p-3 text-caption text-text-secondary">
          <AlertTriangle className="w-4 h-4 text-status-warning shrink-0 mt-0.5" aria-hidden="true" />
          Seller view: only your items are shown. Payment verification and refunds are
          handled by Craftly admins.
        </div>
      )}

      <div className="no-print mt-4">
        <Link href="/admin/orders" className="inline-flex items-center gap-1.5 text-caption font-semibold text-text-secondary hover:text-text-primary">
          <ArrowLeft className="w-4 h-4" /> Back to all orders
        </Link>
      </div>
    </div>
  );
}
