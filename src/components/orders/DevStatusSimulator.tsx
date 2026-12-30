"use client";

import React, { useState } from "react";
import { Wrench } from "lucide-react";
import { Order, OrderStatus } from "@/types";
import { featureFlags } from "@/config/features";
import { getAllowedNextStatuses } from "@/lib/orderStatus";
import { ORDER_STATUS_CONFIG } from "@/components/ui/StatusBadge";
import { orderRepository } from "@/lib/repositories/orderRepository";
import { isSupabaseMode } from "@/lib/config/dataMode";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Badge } from "@/components/ui/Badge";
import { useToast } from "@/components/ui/Toast";

export interface DevStatusSimulatorProps {
  order: Order;
  onUpdated: (updated: Order) => void;
}

export const DevStatusSimulator: React.FC<DevStatusSimulatorProps> = ({
  order,
  onUpdated,
}) => {
  const { showToast } = useToast();
  const [courier, setCourier] = useState(order.tracking?.courier || "BlueDart Express");
  const [trackingId, setTrackingId] = useState(
    order.tracking?.trackingId || `BLU-${order.orderNumber.replace(/\D/g, "")}88`
  );
  const [trackingUrl, setTrackingUrl] = useState(
    order.tracking?.trackingUrl || "https://track.bluedart.com"
  );
  const [loadingStatus, setLoadingStatus] = useState<OrderStatus | null>(null);

  if (
    process.env.NODE_ENV === "production" ||
    !featureFlags.enableDevOrderSimulator ||
    isSupabaseMode()
  ) {
    return null;
  }

  const allowedNext = getAllowedNextStatuses(order.orderStatus);
  const canShipNext = allowedNext.includes("shipped");

  const handleTransition = async (nextStatus: OrderStatus) => {
    if (loadingStatus) return;
    setLoadingStatus(nextStatus);
    try {
      const updated = await orderRepository.updateOrderStatus(
        order.id,
        nextStatus,
        nextStatus === "shipped"
          ? {
              tracking: {
                courier: courier.trim() || "Express Courier",
                trackingId: trackingId.trim() || `TRK-${Date.now().toString().slice(-6)}`,
                trackingUrl: trackingUrl.trim() || "https://shiprocket.co/tracking",
                estimatedDelivery: "3–5 business days",
              },
            }
          : nextStatus === "cancelled"
          ? { reason: "Simulated cancellation in dev tools" }
          : undefined
      );

      onUpdated(updated);
      showToast({
        type: "success",
        title: "Status updated",
        description: `Order moved to ${ORDER_STATUS_CONFIG[nextStatus].label}`,
      });
    } catch (err: unknown) {
      const errorObj = err as Error;
      showToast({
        type: "error",
        title: "Transition failed",
        description: errorObj.message,
      });
    } finally {
      setLoadingStatus(null);
    }
  };

  return (
    <section
      aria-label="Developer tools"
      className="p-5 rounded-2xl bg-surface-soft border-2 border-dashed border-primary/40 space-y-4"
    >
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-2 text-body-sm font-bold text-text-primary">
          <Wrench className="w-4 h-4 text-primary" aria-hidden="true" />
          <span>Developer tools — not visible to customers</span>
        </div>
        <Badge variant="warning" size="sm">
          Dev Only
        </Badge>
      </div>

      {allowedNext.length === 0 ? (
        <p className="text-caption text-text-secondary">
          Order is in final status ({ORDER_STATUS_CONFIG[order.orderStatus].label}). No further transitions allowed.
        </p>
      ) : (
        <div className="space-y-4">
          {canShipNext && (
            <div className="p-4 rounded-xl bg-surface border border-border/80 space-y-3">
              <p className="text-caption font-semibold text-text-primary">
                Shipping details (applied when clicking Shipped)
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <Input
                  id="dev-courier"
                  label="Courier name"
                  value={courier}
                  onChange={(e) => setCourier(e.target.value)}
                />
                <Input
                  id="dev-tracking-id"
                  label="Tracking ID"
                  value={trackingId}
                  onChange={(e) => setTrackingId(e.target.value)}
                />
                <Input
                  id="dev-tracking-url"
                  label="Tracking URL"
                  value={trackingUrl}
                  onChange={(e) => setTrackingUrl(e.target.value)}
                />
              </div>
            </div>
          )}

          <div className="flex flex-wrap gap-2">
            {allowedNext.map((nextStatus) => (
              <Button
                key={nextStatus}
                type="button"
                variant={nextStatus === "cancelled" ? "outline" : "secondary"}
                size="md"
                isLoading={loadingStatus === nextStatus}
                disabled={loadingStatus !== null}
                onClick={() => handleTransition(nextStatus)}
              >
                Move to {ORDER_STATUS_CONFIG[nextStatus].label}
              </Button>
            ))}
          </div>
        </div>
      )}
    </section>
  );
};
