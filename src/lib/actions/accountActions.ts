"use server";

/**
 * Account deletion (Phase 8F): "Delete my account" in Account details.
 *
 * Sequence (Supabase mode):
 *   1. `prepare_account_deletion()` RPC (authenticated, security definer):
 *      blocks with ORDERS_IN_PROGRESS when the user is a buyer or seller of
 *      any open order, otherwise anonymises order rows (kept for accounting),
 *      anonymises review authorship and removes the admin allow-list entry.
 *   2. The auth user is deleted with the service-role admin API, which
 *      cascades: profile → addresses, cart, wishlist, notifications.
 *      `orders.user_id` is SET NULL (migration 008), so anonymised orders
 *      outlive the account.
 *
 * Mock mode has no server account: the action reports success and the client
 * clears its local session.
 */

import { isSupabaseMode } from "@/lib/config/dataMode";
import { getServerAuthContext } from "@/lib/supabase/server";
import { createPaymentServiceClient } from "@/lib/payments/serviceClient";
// Activate the process-wide error reporter (server-only) for this entry.
import "@/lib/monitoring";
import { logServerError } from "@/lib/supabase/serverLogger";
import type { OrderStatus } from "@/types";

export interface DeleteAccountResult {
  ok: boolean;
  code: string;
  message: string;
}

const IN_PROGRESS_STATUSES: OrderStatus[] = [
  "pending_payment",
  "payment_verification",
  "confirmed",
  "packed",
  "shipped",
  "out_for_delivery",
];

function failure(code: string, message: string): DeleteAccountResult {
  return { ok: false, code, message };
}

export async function deleteAccountAction(): Promise<DeleteAccountResult> {
  const context = await getServerAuthContext();
  if (!context) {
    return failure("AUTH_REQUIRED", "Please sign in to delete your account.");
  }
  const userId = context.authUser.id;

  if (!isSupabaseMode()) {
    // Demo mode: the "account" lives in this browser only.
    return { ok: true, code: "OK", message: "Account deleted." };
  }

  // Defence in depth: re-check open orders here as well, so the message is
  // friendly even if the RPC's wording changes.
  const { data: openOrders, error: openError } = await context.supabase
    .from("orders")
    .select("id")
    .in("order_status", IN_PROGRESS_STATUSES)
    .or(`user_id.eq.${userId}`)
    .limit(1);

  if (openError) {
    logServerError("account_delete", {
      action: "delete_account",
      code: "OPEN_ORDER_CHECK_FAILED",
      detail: openError.message,
    });
    return failure(
      "CHECK_FAILED",
      "We could not verify your orders right now. Please try again in a moment."
    );
  }
  if (openOrders && openOrders.length > 0) {
    return failure(
      "ORDERS_IN_PROGRESS",
      "You have orders in progress. Complete or cancel them before deleting your account."
    );
  }

  // 1. Scrub personal data from order/review rows (authenticated RPC).
  const { error: prepareError } = await context.supabase.rpc(
    "prepare_account_deletion"
  );
  if (prepareError) {
    logServerError("account_delete", {
      action: "prepare_account_deletion",
      code: prepareError.code,
      detail: prepareError.message,
    });
    if (prepareError.message?.includes("ORDERS_IN_PROGRESS")) {
      return failure(
        "ORDERS_IN_PROGRESS",
        "You have orders in progress. Complete or cancel them before deleting your account."
      );
    }
    return failure(
      "PREPARE_FAILED",
      "We could not prepare your account for deletion. Please try again or contact support."
    );
  }

  // 2. Delete the auth user (cascades profile → addresses/cart/wishlist/
  //    notifications; orders keep anonymised rows with user_id = null).
  const serviceClient = createPaymentServiceClient();
  if (!serviceClient) {
    logServerError("account_delete", {
      action: "delete_user",
      code: "SERVICE_CLIENT_UNAVAILABLE",
    });
    return failure(
      "NOT_CONFIGURED",
      "Account deletion is not available right now. Please contact support."
    );
  }

  const { error: deleteError } = await serviceClient.auth.admin.deleteUser(
    userId
  );
  if (deleteError) {
    logServerError("account_delete", {
      action: "delete_user",
      code: deleteError.code,
      detail: deleteError.message,
    });
    return failure(
      "DELETE_FAILED",
      "We could not delete your account. Please try again or contact support."
    );
  }

  return {
    ok: true,
    code: "OK",
    message: "Your account has been deleted.",
  };
}
