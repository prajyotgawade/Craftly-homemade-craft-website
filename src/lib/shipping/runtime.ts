/**
 * Server runtime for shipping sync (Phase 8E).
 *
 * Chooses the concrete store + order mover behind `processShippingEvent`:
 *   * supabase mode → service-role store + `update_order_status` RPC
 *     (the same SQL function the manual "Ship order" form calls, so
 *     history and notifications are identical),
 *   * mock mode     → in-memory store + in-process mover (webhook/polling
 *     are live-account features; in mock mode they degrade gracefully).
 *
 * Returns null when supabase mode has no `SUPABASE_SERVICE_ROLE_KEY` —
 * routes answer 503 instead of silently failing.
 */

import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database";
import type { OrderStatus } from "@/types";
import { isSupabaseMode } from "@/lib/config/dataMode";
import { createShippingServiceClient, SupabaseShipmentStore } from "./shipmentStore";
import { MockShipmentStore } from "./mockShipmentStore";
import type { OrderMover, ShippingRuntime } from "./sync";

class SupabaseOrderMover implements OrderMover {
  constructor(private readonly client: SupabaseClient<Database>) {}

  async getOrderStatus(orderId: string): Promise<OrderStatus | null> {
    const { data } = await this.client
      .from("orders")
      .select("order_status")
      .eq("id", orderId)
      .maybeSingle();
    return (data?.order_status as OrderStatus | undefined) ?? null;
  }

  async moveOrder(
    orderId: string,
    target: OrderStatus,
    meta: { courier?: string; trackingId?: string; trackingUrl?: string; note?: string }
  ): Promise<{ applied: boolean; error?: string }> {
    const { error } = await this.client.rpc("update_order_status", {
      p_order_id: orderId,
      p_new_status: target,
      p_courier: meta.courier ?? null,
      p_tracking_id: meta.trackingId ?? null,
      p_tracking_url: meta.trackingUrl ?? null,
      p_note: meta.note ?? null,
    });

    if (error) {
      // INVALID_TRANSITION = someone moved the order first (or a late scan
      // tried to go backwards). Not a failure of the sync itself.
      const invalid =
        error.message?.includes("INVALID_TRANSITION") ||
        error.message?.includes("Cannot transition");
      return { applied: false, error: invalid ? "invalid_transition" : error.message };
    }
    return { applied: true };
  }
}

/**
 * Mock-mode mover. Order status lives in the browser's mock store, so a
 * server-side webhook can only track an in-process shadow of it — enough
 * for a demo; the real mock flow drives status through the client-side
 * repository (Re-check button) which persists like every other mock write.
 */
class MockOrderMover implements OrderMover {
  private readonly statuses = new Map<string, OrderStatus>();

  async getOrderStatus(orderId: string): Promise<OrderStatus | null> {
    if (this.statuses.has(orderId)) return this.statuses.get(orderId) ?? null;
    const { readOrders } = await import("@/lib/repositories/orderRepository");
    return readOrders().find((order) => order.id === orderId)?.orderStatus ?? null;
  }

  async moveOrder(
    orderId: string,
    target: OrderStatus
  ): Promise<{ applied: boolean; error?: string }> {
    const current = await this.getOrderStatus(orderId);
    if (!current) return { applied: false, error: "order_not_found" };
    // Reuse the shared transition table so mock mirrors SQL exactly.
    const { isOrderTransitionAllowed } = await import("@/lib/orderStatus");
    if (!isOrderTransitionAllowed(current, target)) {
      return { applied: false, error: "invalid_transition" };
    }
    this.statuses.set(orderId, target);
    return { applied: true };
  }
}

let mockRuntime: ShippingRuntime | null = null;

/**
 * Runtime for webhook/polling/re-check processing, or null when the
 * service-role key is missing in supabase mode.
 */
export function getShippingRuntime(): ShippingRuntime | null {
  if (isSupabaseMode()) {
    const client = createShippingServiceClient();
    if (!client) return null;
    return { store: new SupabaseShipmentStore(client), mover: new SupabaseOrderMover(client) };
  }

  // Mock mode: one shared in-process runtime.
  if (!mockRuntime) {
    mockRuntime = { store: new MockShipmentStore(), mover: new MockOrderMover() };
  }
  return mockRuntime;
}
