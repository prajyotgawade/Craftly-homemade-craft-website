import React, { Suspense } from "react";
import { Metadata } from "next";
import { AuthGuard } from "@/components/auth/AuthGuard";
import { CheckoutFlow } from "@/components/checkout/CheckoutFlow";
import { Skeleton } from "@/components/ui/Skeleton";

export const metadata: Metadata = {
  title: "Checkout",
  description: "Complete your prepaid order for handcrafted Indian goods.",
};

export default function CheckoutPage() {
  return (
    <AuthGuard>
      <Suspense
        fallback={
          <div className="space-y-6 py-2">
            <Skeleton className="h-8 w-44" />
            <Skeleton className="h-14 w-full rounded-2xl" />
            <Skeleton className="h-64 w-full rounded-2xl" />
          </div>
        }
      >
        <CheckoutFlow />
      </Suspense>
    </AuthGuard>
  );
}
