"use client";

import React from "react";
import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { Order, OrderStatus } from "@/types";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { ProductImage } from "@/components/product/ProductImage";
import { formatINR } from "@/lib/utils";

export interface OrderCardProps {
  order: Order;
}

const STATUS_HINTS: Record<OrderStatus, string> = {
  pending_payment: "Awaiting payment completion",
  payment_verification: "Payment under verification",
  confirmed: "Confirmed by artisan studio",
  packed: "Packed and ready for pickup",
  shipped: "In transit to your city",
  out_for_delivery: "Arriving soon",
  delivered: "Delivered to your address",
  cancelled: "Order cancelled",
};

export const OrderCard: React.FC<OrderCardProps> = ({ order }) => {
  const formattedDate = new Date(order.createdAt).toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });

  const firstItem = order.items[0];
  const extraItemsCount = Math.max(0, order.items.length - 1);
  const statusHint = STATUS_HINTS[order.orderStatus] || "View order updates";

  return (
    <Link
      href={`/account/orders/${encodeURIComponent(order.id)}`}
      className="block group rounded-2xl bg-surface border border-border/80 shadow-soft-xs overflow-hidden transition-all hover:border-primary/40 hover:shadow-soft-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
    >
      {/* Top Row: Order Number, Date, StatusBadge */}
      <div className="p-4 sm:p-5 bg-surface-soft/50 border-b border-border/60 flex items-center justify-between gap-3 flex-wrap">
        <div className="space-y-0.5">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="font-mono font-bold text-text-primary text-body-sm">
              #{order.orderNumber}
            </span>
            <span className="text-text-muted text-caption" aria-hidden="true">
              ·
            </span>
            <span className="text-caption text-text-secondary">
              {formattedDate}
            </span>
          </div>
          <p className="text-caption text-text-muted">{statusHint}</p>
        </div>

        <StatusBadge status={order.orderStatus} />
      </div>

      {/* Body: First Item Snapshot + "+N more" + Total + Chevron */}
      <div className="p-4 sm:p-5 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3.5 min-w-0 flex-1">
          <div className="relative w-16 h-16 sm:w-18 sm:h-18 rounded-xl overflow-hidden shrink-0 border border-border/60">
            <ProductImage
              imageKey={firstItem?.image}
              title={firstItem?.title || "Order item"}
              aspectRatio="1/1"
            />
            {extraItemsCount > 0 && (
              <span className="absolute bottom-1 right-1 px-1.5 py-0.5 rounded-md bg-text-primary/85 text-white text-[10px] font-bold leading-none">
                +{extraItemsCount}
              </span>
            )}
          </div>

          <div className="min-w-0 flex-1">
            <h3 className="font-semibold text-text-primary text-body-sm sm:text-body truncate group-hover:text-primary transition-colors">
              {firstItem?.title || "Handcrafted creation"}
            </h3>
            <p className="text-caption text-text-secondary mt-0.5">
              {extraItemsCount > 0
                ? `+${extraItemsCount} more ${extraItemsCount === 1 ? "item" : "items"}`
                : `Qty: ${firstItem?.quantity ?? 1}`}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <div className="text-right">
            <span className="text-[11px] text-text-muted block">Total</span>
            <span className="font-bold text-text-primary text-body sm:text-h3">
              {formatINR(order.totalPayable)}
            </span>
          </div>
          <ChevronRight className="w-5 h-5 text-text-muted group-hover:text-primary group-hover:translate-x-0.5 transition-all" />
        </div>
      </div>
    </Link>
  );
};
