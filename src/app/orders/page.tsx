"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { AuthGuard } from "@/components/auth/AuthGuard";

function OrdersRedirect() {
  const router = useRouter();

  useEffect(() => {
    router.replace("/account/orders");
  }, [router]);

  return null;
}

export default function OrdersShortcutPage() {
  return (
    <AuthGuard>
      <OrdersRedirect />
    </AuthGuard>
  );
}
