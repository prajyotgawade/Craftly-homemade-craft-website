"use client";

/**
 * Shipping panel (Phase 8E) — replaces the disabled Shiprocket stub on the
 * admin/seller order detail page.
 *
 * Flow: check couriers → pick one (or auto) → create shipment → AWB +
 * label/manifest/pickup/cancel/re-check. On success the parent swaps in
 * the updated order (status `shipped` via the same path as manual
 * shipping). Renders nothing when Shiprocket is not configured, so the
 * storefront/admin degrades gracefully.
 *
 * Admin-only extras: courier charge and the RTO/failed attention note.
 */

import React, { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  Check,
  Copy,
  ExternalLink,
  Package,
  Printer,
  RefreshCw,
  Truck,
  X,
} from "lucide-react";
import type { Order } from "@/types";
import { shippingRepository } from "@/lib/repositories/shippingRepository";
import type { CourierOfferView } from "@/lib/actions/shippingActions";
import type { ShipmentRecord } from "@/lib/shipping/mockShipmentStore";
import { buildTrackingUrl } from "@/lib/shipping/types";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { Input } from "@/components/ui/Input";
import { Textarea } from "@/components/ui/Textarea";
import { useToast } from "@/components/ui/Toast";

export interface ShippingPanelProps {
  order: Order;
  role: "admin" | "seller";
  sellerId?: string;
  /** Called with the updated order after a shipment changes its status. */
  onOrderUpdated: (order: Order) => void;
  /** Opens the existing manual "Ship order" dialog. */
  onShipManually: () => void;
}

type PanelPhase = "loading" | "hidden" | "ready";

const MAPPED_BADGE: Record<string, { label: string; variant: "primary" | "success" | "warning" | "error" | "muted" }> = {
  booked: { label: "Booked", variant: "muted" },
  shipped: { label: "In transit", variant: "primary" },
  out_for_delivery: { label: "Out for delivery", variant: "primary" },
  delivered: { label: "Delivered", variant: "success" },
  needs_attention: { label: "Needs attention", variant: "error" },
  cancelled: { label: "Cancelled", variant: "muted" },
  unknown: { label: "Tracking", variant: "muted" },
};

function formatDateTime(iso?: string | null): string {
  if (!iso) return "—";
  const parsed = Date.parse(iso);
  if (Number.isNaN(parsed)) return "—";
  return new Date(parsed).toLocaleString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

function errorMessage(error: unknown): string {
  if (error && typeof error === "object" && "message" in error) {
    return String((error as { message: unknown }).message);
  }
  return "Please try again.";
}

const AwbCopy: React.FC<{ value: string }> = ({ value }) => {
  const { showToast } = useToast();
  const [copied, setCopied] = useState(false);
  return (
    <span className="inline-flex items-center gap-1 min-w-0">
      <code className="text-caption font-semibold text-text-primary truncate">{value}</code>
      <button
        type="button"
        aria-label="Copy AWB"
        className="inline-flex items-center justify-center w-7 h-7 rounded-lg text-text-secondary hover:bg-surface-soft"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(value);
            setCopied(true);
            showToast({ type: "success", title: "AWB copied" });
            setTimeout(() => setCopied(false), 1600);
          } catch {
            showToast({ type: "error", title: "Could not copy", description: "Copy it manually." });
          }
        }}
      >
        {copied ? <Check className="w-3.5 h-3.5 text-status-success" /> : <Copy className="w-3.5 h-3.5" />}
      </button>
    </span>
  );
};

export const ShippingPanel: React.FC<ShippingPanelProps> = ({
  order,
  role,
  sellerId,
  onOrderUpdated,
  onShipManually,
}) => {
  const { showToast } = useToast();
  const scope = { role, sellerId };
  const [phase, setPhase] = useState<PanelPhase>("loading");
  const [shipments, setShipments] = useState<ShipmentRecord[]>([]);
  const [couriers, setCouriers] = useState<CourierOfferView[] | null>(null);
  const [selectedCourier, setSelectedCourier] = useState<number | null>(null);
  const [isBusy, setIsBusy] = useState(false);
  const [note, setNote] = useState("");

  const refreshShipments = useCallback(async () => {
    try {
      const list = await shippingRepository.listForOrder(scope, order.id);
      setShipments(list);
      return list;
    } catch {
      return [] as ShipmentRecord[];
    }
    // scope object is recreated per render; keying on its primitives keeps
    // the callback stable enough for the effect below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [order.id, role, sellerId]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const setup = await shippingRepository.getSetup();
        if (cancelled) return;
        if (setup.mode === "disabled") {
          setPhase("hidden");
          return;
        }
        await refreshShipments();
        if (!cancelled) setPhase("ready");
      } catch {
        if (!cancelled) setPhase("hidden");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [refreshShipments]);

  const activeShipment =
    shipments.find((entry) => entry.mappedStatus !== "cancelled") ?? shipments[0] ?? null;
  const canCreate =
    !activeShipment &&
    (order.orderStatus === "confirmed" || order.orderStatus === "packed");

  const fail = (title: string, error: unknown) =>
    showToast({ type: "error", title, description: errorMessage(error) });

  const handleCheckCouriers = async () => {
    setIsBusy(true);
    try {
      const result = await shippingRepository.checkCouriers(scope, order.id);
      setCouriers(result.couriers);
      setSelectedCourier(null);
      if (result.couriers.length === 0) {
        showToast({
          type: "warning",
          title: "No courier available",
          description: "No courier is serviceable for this address right now.",
        });
      }
    } catch (error) {
      fail("Could not check couriers", error);
    } finally {
      setIsBusy(false);
    }
  };

  const handleCreateShipment = async () => {
    setIsBusy(true);
    try {
      const result = await shippingRepository.createShipment(
        scope,
        order.id,
        selectedCourier ?? undefined
      );
      setCouriers(null);
      await refreshShipments();
      onOrderUpdated(result.order);
      showToast({
        type: "success",
        title: "Shipment created",
        description: `AWB ${result.shipment.awbCode ?? "assigned"} · ${result.shipment.courierName ?? "courier"}`,
      });
    } catch (error) {
      fail("Could not create shipment", error);
    } finally {
      setIsBusy(false);
    }
  };

  const runShipmentAction = async (
    title: string,
    action: () => Promise<unknown>,
    success?: string
  ) => {
    setIsBusy(true);
    try {
      await action();
      await refreshShipments();
      if (success) showToast({ type: "success", title: success });
    } catch (error) {
      fail(title, error);
    } finally {
      setIsBusy(false);
    }
  };

  const openDocument = async (kind: "label" | "manifest") => {
    if (!activeShipment) return;
    setIsBusy(true);
    try {
      const { url } = await shippingRepository.getDocument(scope, activeShipment.id, kind);
      window.open(url, "_blank", "noopener,noreferrer");
    } catch (error) {
      fail(`Could not generate ${kind}`, error);
    } finally {
      setIsBusy(false);
    }
  };

  const handleRecheck = async () => {
    if (!activeShipment) return;
    setIsBusy(true);
    try {
      const result = await shippingRepository.recheck(scope, activeShipment.id);
      await refreshShipments();
      if (result.appliedSteps.length > 0) {
        const latest = result.appliedSteps[result.appliedSteps.length - 1];
        onOrderUpdated({ ...order, orderStatus: latest });
      }
      showToast({
        type: result.needsAttention ? "warning" : "success",
        title: result.needsAttention ? "Shipment needs attention" : "Status refreshed",
        description: result.needsAttention
          ? "The carrier reported a failed/RTO attempt — review the note below."
          : result.appliedSteps.length > 0
            ? `Order moved to ${result.appliedSteps.join(" → ")}.`
            : "No new scans since the last check.",
      });
    } catch (error) {
      fail("Re-check failed", error);
    } finally {
      setIsBusy(false);
    }
  };

  if (phase === "hidden") return null;

  const badge = activeShipment
    ? MAPPED_BADGE[activeShipment.mappedStatus] ?? MAPPED_BADGE.unknown
    : null;

  return (
    <Card className="p-5 space-y-4">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-h3 font-semibold text-text-primary flex items-center gap-2">
          <Truck className="w-4 h-4 text-text-secondary" aria-hidden="true" />
          Shipping
        </h3>
        {phase === "loading" ? (
          <Badge variant="muted" size="sm">Loading…</Badge>
        ) : badge ? (
          <Badge variant={badge.variant} size="sm">{badge.label}</Badge>
        ) : null}
      </div>

      {phase === "loading" ? (
        <p className="text-caption text-text-secondary">Checking Shiprocket setup…</p>
      ) : !activeShipment && !canCreate ? (
        <p className="text-caption text-text-secondary">
          Shipments can be created once the payment is confirmed.
        </p>
      ) : null}

      {/* --- Courier check + create ------------------------------------ */}
      {canCreate && (
        <div className="space-y-3">
          {couriers === null ? (
            <Button
              variant="secondary"
              size="md"
              fullWidth
              isLoading={isBusy}
              leftIcon={<Truck className="w-4 h-4" />}
              onClick={() => void handleCheckCouriers()}
            >
              Check available couriers
            </Button>
          ) : (
            <>
              <div className="space-y-2">
                <label className="flex items-center gap-2 rounded-xl border border-border px-3 py-2 cursor-pointer has-[:checked]:border-primary">
                  <input
                    type="radio"
                    name="craftly-courier"
                    checked={selectedCourier === null}
                    onChange={() => setSelectedCourier(null)}
                    className="accent-primary"
                  />
                  <span className="text-body-sm font-medium text-text-primary">
                    Auto-pick (recommended)
                  </span>
                </label>
                {couriers.map((courier) => (
                  <label
                    key={courier.courierId}
                    className="flex items-center justify-between gap-3 rounded-xl border border-border px-3 py-2 cursor-pointer has-[:checked]:border-primary"
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <input
                        type="radio"
                        name="craftly-courier"
                        checked={selectedCourier === courier.courierId}
                        onChange={() => setSelectedCourier(courier.courierId)}
                        className="accent-primary"
                      />
                      <span className="text-body-sm text-text-primary truncate">
                        {courier.courierName}
                      </span>
                    </span>
                    <span className="text-caption text-text-secondary whitespace-nowrap tabular-nums">
                      ₹{courier.rate.toFixed(0)}
                      {courier.estimatedDays !== null && ` · ${courier.estimatedDays}d`}
                    </span>
                  </label>
                ))}
                {couriers.length === 0 && (
                  <p className="text-caption text-status-error">
                    No courier is serviceable for this address.
                  </p>
                )}
              </div>
              <div className="flex gap-2">
                <Button
                  variant="outline"
                  size="md"
                  fullWidth
                  onClick={() => setCouriers(null)}
                  disabled={isBusy}
                >
                  Back
                </Button>
                <Button
                  variant="primary"
                  size="md"
                  fullWidth
                  isLoading={isBusy}
                  disabled={couriers.length === 0}
                  onClick={() => void handleCreateShipment()}
                >
                  Create shipment
                </Button>
              </div>
            </>
          )}
        </div>
      )}

      {/* --- Existing shipment ----------------------------------------- */}
      {activeShipment && (
        <div className="space-y-3 rounded-xl bg-surface-soft p-3">
          <div className="flex items-center justify-between gap-2">
            <p className="text-body-sm font-semibold text-text-primary">
              {activeShipment.courierName ?? "Courier"}
            </p>
            <Badge variant={badge?.variant ?? "muted"} size="sm">
              {activeShipment.status}
            </Badge>
          </div>

          {activeShipment.awbCode && (
            <div className="flex items-center justify-between gap-2 text-caption">
              <span className="text-text-secondary">AWB</span>
              <AwbCopy value={activeShipment.awbCode} />
            </div>
          )}
          <div className="flex items-center justify-between gap-2 text-caption">
            <span className="text-text-secondary">Estimated delivery</span>
            <span className="text-text-primary">{formatDateTime(activeShipment.estimatedDelivery)}</span>
          </div>
          <div className="flex items-center justify-between gap-2 text-caption">
            <span className="text-text-secondary">Last activity</span>
            <span className="text-text-primary text-right">
              {activeShipment.lastActivity || "—"}
              {activeShipment.lastActivityAt && (
                <span className="block text-[11px] text-text-muted">
                  {formatDateTime(activeShipment.lastActivityAt)}
                </span>
              )}
            </span>
          </div>
          {role === "admin" && activeShipment.courierCharge !== null && (
            <div className="flex items-center justify-between gap-2 text-caption">
              <span className="text-text-secondary">Courier charge</span>
              <span className="text-text-primary tabular-nums">
                ₹{activeShipment.courierCharge.toFixed(0)}
              </span>
            </div>
          )}

          <div className="grid grid-cols-2 gap-2 pt-1">
            <Button
              variant="secondary"
              size="sm"
              isLoading={isBusy}
              leftIcon={<Printer className="w-3.5 h-3.5" />}
              onClick={() => void openDocument("label")}
              disabled={!activeShipment.awbCode}
            >
              Label
            </Button>
            <Button
              variant="secondary"
              size="sm"
              isLoading={isBusy}
              leftIcon={<Package className="w-3.5 h-3.5" />}
              onClick={() => void openDocument("manifest")}
            >
              Manifest
            </Button>
            <Button
              variant="secondary"
              size="sm"
              isLoading={isBusy}
              leftIcon={<Truck className="w-3.5 h-3.5" />}
              onClick={() =>
                void runShipmentAction(
                  "Could not schedule pickup",
                  () => shippingRepository.schedulePickup(scope, activeShipment.id),
                  "Pickup requested"
                )
              }
            >
              Schedule pickup
            </Button>
            <Button
              variant="secondary"
              size="sm"
              isLoading={isBusy}
              leftIcon={<RefreshCw className="w-3.5 h-3.5" />}
              onClick={() => void handleRecheck()}
              disabled={!activeShipment.awbCode}
            >
              Re-check status
            </Button>
          </div>

          <div className="flex gap-2">
            {activeShipment.awbCode && (
              <a
                href={activeShipment.trackingUrl || buildTrackingUrl(activeShipment.awbCode)}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center justify-center gap-1.5 flex-1 rounded-xl border border-border px-3 py-2 text-caption font-semibold text-text-secondary hover:bg-surface transition-colors"
              >
                Track parcel
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            )}
            <Button
              variant="outline"
              size="sm"
              isLoading={isBusy}
              leftIcon={<X className="w-3.5 h-3.5" />}
              onClick={() =>
                void runShipmentAction(
                  "Could not cancel shipment",
                  async () => {
                    await shippingRepository.cancelShipment(scope, activeShipment.id);
                    await refreshShipments();
                  },
                  "Shipment cancelled — the order is untouched."
                )
              }
            >
              Cancel
            </Button>
          </div>

          {role === "admin" &&
            (activeShipment.mappedStatus === "needs_attention" ||
              activeShipment.attentionNote) && (
              <div className="space-y-2 border-t border-border pt-3">
                <p className="text-caption font-semibold text-status-error flex items-center gap-1.5">
                  <AlertTriangle className="w-3.5 h-3.5" />
                  Delivery problem — follow up manually
                </p>
                <Textarea
                  label="Admin note"
                  rows={2}
                  value={note || activeShipment.attentionNote || ""}
                  onChange={(event) => setNote(event.target.value)}
                  placeholder="e.g. Called customer — retry tomorrow. No auto refund."
                />
                <Button
                  variant="secondary"
                  size="sm"
                  isLoading={isBusy}
                  onClick={() =>
                    void runShipmentAction(
                      "Could not save note",
                      async () => {
                        await shippingRepository.saveNote(
                          scope,
                          activeShipment.id,
                          note || activeShipment.attentionNote || ""
                        );
                        setNote("");
                      },
                      "Note saved"
                    )
                  }
                >
                  Save note
                </Button>
              </div>
            )}
        </div>
      )}

      {/* --- Manual fallback ------------------------------------------- */}
      <div className="pt-2 border-t border-border">
        <Button
          variant="ghost"
          size="md"
          fullWidth
          leftIcon={<Truck className="w-4 h-4" />}
          onClick={onShipManually}
          disabled={order.orderStatus !== "confirmed" && order.orderStatus !== "packed"}
        >
          Ship manually instead
        </Button>
        <p className="mt-1 text-[11px] text-text-muted text-center">
          Enter a courier and tracking ID by hand — no Shiprocket booking.
        </p>
      </div>
    </Card>
  );
};
