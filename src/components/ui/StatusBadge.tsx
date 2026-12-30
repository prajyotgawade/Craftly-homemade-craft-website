import React from "react";
import { OrderStatus } from "@/types";
import { Badge, BadgeVariant } from "./Badge";
import {
  CheckCircle2,
  Clock,
  Package,
  Truck,
  XCircle,
  ShieldAlert,
} from "lucide-react";

export interface StatusBadgeProps {
  status: OrderStatus;
  size?: "sm" | "md";
  showIcon?: boolean;
  className?: string;
}

interface StatusConfigEntry {
  label: string;
  variant: BadgeVariant;
  icon: React.ElementType;
}

export const ORDER_STATUS_CONFIG: Record<OrderStatus, StatusConfigEntry> = {
  pending_payment: {
    label: "Pending payment",
    variant: "muted",
    icon: Clock,
  },
  payment_verification: {
    label: "Payment under verification",
    variant: "warning",
    icon: ShieldAlert,
  },
  confirmed: {
    label: "Confirmed",
    variant: "secondary",
    icon: CheckCircle2,
  },
  packed: {
    label: "Packed",
    variant: "secondary",
    icon: Package,
  },
  shipped: {
    label: "Shipped",
    variant: "secondary",
    icon: Truck,
  },
  out_for_delivery: {
    label: "Out for delivery",
    variant: "secondary",
    icon: Truck,
  },
  delivered: {
    label: "Delivered",
    variant: "success",
    icon: CheckCircle2,
  },
  cancelled: {
    label: "Cancelled",
    variant: "error",
    icon: XCircle,
  },
};

/**
 * Reusable order status pill with consistent proper-case labels and semantic colors:
 * green = delivered, saffron = in-progress/verification, red = cancelled, grey = pending.
 */
export const StatusBadge: React.FC<StatusBadgeProps> = ({
  status,
  size = "md",
  showIcon = true,
  className,
}) => {
  const config = ORDER_STATUS_CONFIG[status] || {
    label: "Pending payment",
    variant: "muted" as BadgeVariant,
    icon: Clock,
  };
  const Icon = config.icon;

  return (
    <Badge variant={config.variant} size={size} className={className}>
      {showIcon && <Icon className="w-3.5 h-3.5 shrink-0" />}
      <span>{config.label}</span>
    </Badge>
  );
};
