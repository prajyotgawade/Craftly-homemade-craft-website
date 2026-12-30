"use client";

import React, { useEffect } from "react";
import Link from "next/link";
import { AlertCircle } from "lucide-react";
import { EmptyState } from "@/components/ui/EmptyState";
import { Button } from "@/components/ui/Button";

export default function CheckoutError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("[CheckoutError]", error);
  }, [error]);

  return (
    <div className="py-12 max-w-lg space-y-4">
      <EmptyState
        icon={<AlertCircle className="w-10 h-10 text-status-error" />}
        title="Checkout ran into an issue"
        description="Your shopping bag items are safe. Please try again or return to your cart."
      />
      <div className="flex flex-col sm:flex-row gap-3">
        <Button type="button" variant="primary" size="md" fullWidth onClick={() => reset()}>
          Try Again
        </Button>
        <Link href="/cart" className="flex-1">
          <Button type="button" variant="outline" size="md" fullWidth>
            Return to Cart
          </Button>
        </Link>
      </div>
    </div>
  );
}
