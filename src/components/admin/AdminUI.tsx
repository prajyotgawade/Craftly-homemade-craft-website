"use client";

import React from "react";
import Link from "next/link";
import { ArrowLeft, AlertCircle, Lock, RefreshCw } from "lucide-react";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Badge, type BadgeVariant } from "@/components/ui/Badge";
import { cn } from "@/lib/utils";

export const AdminPageHeader: React.FC<{
  title: string;
  description?: string;
  backHref?: string;
  actions?: React.ReactNode;
}> = ({ title, description, backHref, actions }) => (
  <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between mb-6">
    <div className="min-w-0">
      {backHref && (
        <Link
          href={backHref}
          className="inline-flex items-center gap-1.5 min-h-[32px] text-caption font-semibold text-text-secondary hover:text-text-primary mb-1"
        >
          <ArrowLeft className="w-4 h-4" aria-hidden="true" />
          Back
        </Link>
      )}
      <h2 className="text-h1 font-bold text-text-primary tracking-tight">{title}</h2>
      {description && (
        <p className="mt-1 text-body-sm text-text-secondary max-w-2xl">{description}</p>
      )}
    </div>
    {actions && <div className="flex flex-wrap items-center gap-2 shrink-0">{actions}</div>}
  </div>
);

const toneStyles = {
  primary: "bg-primary-subtle text-primary",
  success: "bg-status-success-subtle text-status-success",
  warning: "bg-status-warning-subtle text-status-warning",
  error: "bg-status-error-subtle text-status-error",
  neutral: "bg-surface-soft text-text-secondary",
} as const;

export const AdminStatCard: React.FC<{
  label: string;
  value: string;
  hint?: string;
  icon: React.ElementType;
  tone?: keyof typeof toneStyles;
}> = ({ label, value, hint, icon: Icon, tone = "primary" }) => (
  <Card className="p-4 sm:p-5">
    <div className="flex items-start justify-between gap-3">
      <div className="min-w-0">
        <p className="text-caption font-medium text-text-secondary">{label}</p>
        <p className="mt-1 text-h2 font-bold text-text-primary tabular-nums break-words">
          {value}
        </p>
        {hint && <p className="mt-1 text-[11px] text-text-muted">{hint}</p>}
      </div>
      <span
        className={cn(
          "inline-flex items-center justify-center w-10 h-10 rounded-xl shrink-0",
          toneStyles[tone]
        )}
        aria-hidden="true"
      >
        <Icon className="w-5 h-5" />
      </span>
    </div>
  </Card>
);

export const AdminErrorState: React.FC<{ message: string; onRetry?: () => void }> = ({
  message,
  onRetry,
}) => (
  <div role="alert" className="rounded-2xl border border-status-error/30 bg-status-error-subtle p-6 text-center">
    <AlertCircle className="w-8 h-8 text-status-error mx-auto" aria-hidden="true" />
    <p className="mt-2 text-body-sm font-semibold text-text-primary">Something went wrong</p>
    <p className="mt-1 text-caption text-text-secondary">{message}</p>
    {onRetry && (
      <Button
        variant="secondary"
        size="sm"
        className="mt-3"
        onClick={onRetry}
        leftIcon={<RefreshCw className="w-4 h-4" />}
      >
        Try again
      </Button>
    )}
  </div>
);

export const AdminOnlyNotice: React.FC<{ feature: string }> = ({ feature }) => (
  <Card className="p-8 text-center">
    <div className="w-14 h-14 mx-auto rounded-2xl bg-surface-soft flex items-center justify-center">
      <Lock className="w-7 h-7 text-text-secondary" aria-hidden="true" />
    </div>
    <h2 className="mt-4 text-h2 font-bold text-text-primary">Admin access only</h2>
    <p className="mt-1 text-body-sm text-text-secondary">
      {feature} can only be managed by a platform administrator. Sellers have read-only
      access to their own data elsewhere in the panel.
    </p>
    <Link href="/admin" className="inline-block mt-4">
      <Button variant="secondary" size="md">Back to dashboard</Button>
    </Link>
  </Card>
);

export const AdminPagination: React.FC<{
  page: number;
  hasMore: boolean;
  total: number;
  limit: number;
  onPageChange: (page: number) => void;
  label?: string;
}> = ({ page, hasMore, total, limit, onPageChange, label = "items" }) => {
  if (total <= limit) return null;
  const start = total === 0 ? 0 : (page - 1) * limit + 1;
  const end = Math.min(page * limit, total);

  return (
    <div className="flex flex-col sm:flex-row items-center justify-between gap-3 mt-4">
      <p className="text-caption text-text-secondary">
        Showing {start}–{end} of {total} {label}
      </p>
      <div className="flex items-center gap-2">
        <Button
          variant="secondary"
          size="sm"
          disabled={page <= 1}
          onClick={() => onPageChange(page - 1)}
        >
          Previous
        </Button>
        <span className="text-caption font-semibold text-text-primary px-2">Page {page}</span>
        <Button
          variant="secondary"
          size="sm"
          disabled={!hasMore}
          onClick={() => onPageChange(page + 1)}
        >
          Next
        </Button>
      </div>
    </div>
  );
};

export const PAYMENT_STATUS_META: Record<
  string,
  { label: string; variant: BadgeVariant }
> = {
  pending: { label: "Payment pending", variant: "muted" },
  verification: { label: "Verification needed", variant: "warning" },
  paid: { label: "Paid", variant: "success" },
  failed: { label: "Payment failed", variant: "error" },
  refund_pending: { label: "Refund pending", variant: "warning" },
  refunded: { label: "Refunded", variant: "muted" },
};

export const PaymentStatusBadge: React.FC<{ status: string }> = ({ status }) => {
  const meta = PAYMENT_STATUS_META[status] || {
    label: status,
    variant: "muted" as BadgeVariant,
  };
  return <Badge variant={meta.variant} size="sm">{meta.label}</Badge>;
};

export const AdminSkeleton: React.FC<{ rows?: number }> = ({ rows = 4 }) => (
  <div className="space-y-3" aria-busy="true" aria-label="Loading">
    <div className="h-10 w-full animate-pulse rounded-xl bg-surface-muted/70" />
    {Array.from({ length: rows }).map((_, index) => (
      <div key={index} className="h-24 w-full animate-pulse rounded-2xl bg-surface-muted/70" />
    ))}
  </div>
);
