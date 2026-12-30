/**
 * Service-role shipment persistence (Phase 8E).
 *
 * `shipments` / `shipping_events` have NO client insert/update policies
 * (migration 007), so every write happens here with the service-role key —
 * the same pattern as payment webhooks (`src/lib/payments/serviceClient.ts`).
 * Role checks for shipping ACTIONS happen before any call into this module;
 * the webhook/sync paths are protected by their own secrets.
 *
 * The event table's `(provider, event_key)` unique constraint is the replay
 * guard: a redelivered webhook inserts the same key and gets `duplicate`.
 */

import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "@/types/database";
import { getServiceRoleKey } from "@/lib/payments/config";
import type { MappedShipmentStatus } from "./statusMap";
import type {
  NewShipmentInput,
  ShipmentEventInput,
  ShipmentPatch,
  ShipmentRecord,
  ShipmentStore,
} from "./mockShipmentStore";

type ShipmentRow = Database["public"]["Tables"]["shipments"]["Row"];

export function createShippingServiceClient(): SupabaseClient<Database> | null {
  const serviceRoleKey = getServiceRoleKey();
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  if (!serviceRoleKey || !url) return null;

  return createClient<Database>(url, serviceRoleKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
}

/** Row → app record (single mapping used by every reader). */
export function mapShipmentRow(row: ShipmentRow): ShipmentRecord {
  return {
    id: row.id,
    orderId: row.order_id,
    sellerId: row.seller_id,
    shiprocketOrderId: row.shiprocket_order_id,
    shiprocketShipmentId: row.shiprocket_shipment_id,
    awbCode: row.awb_code,
    courierName: row.courier_name,
    courierId: row.courier_id,
    trackingUrl: row.tracking_url,
    labelUrl: row.label_url,
    manifestUrl: row.manifest_url,
    status: row.status,
    mappedStatus: row.mapped_status as MappedShipmentStatus,
    courierCharge: row.courier_charge === null ? null : Number(row.courier_charge),
    attentionNote: row.attention_note,
    lastActivity: row.last_activity,
    lastActivityAt: row.last_activity_at,
    pickupScheduledAt: row.pickup_scheduled_at,
    estimatedDelivery: row.estimated_delivery,
    weightGrams: row.weight_grams,
    lengthCm: row.length_cm,
    widthCm: row.width_cm,
    heightCm: row.height_cm,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

/** App record patch → DB column patch. */
function toRowPatch(patch: ShipmentPatch): Database["public"]["Tables"]["shipments"]["Update"] {
  const row: Database["public"]["Tables"]["shipments"]["Update"] = {};
  if ("sellerId" in patch) row.seller_id = patch.sellerId;
  if ("shiprocketOrderId" in patch) row.shiprocket_order_id = patch.shiprocketOrderId;
  if ("shiprocketShipmentId" in patch) row.shiprocket_shipment_id = patch.shiprocketShipmentId;
  if ("awbCode" in patch) row.awb_code = patch.awbCode;
  if ("courierName" in patch) row.courier_name = patch.courierName;
  if ("courierId" in patch) row.courier_id = patch.courierId;
  if ("trackingUrl" in patch) row.tracking_url = patch.trackingUrl;
  if ("labelUrl" in patch) row.label_url = patch.labelUrl;
  if ("manifestUrl" in patch) row.manifest_url = patch.manifestUrl;
  if ("status" in patch) row.status = patch.status;
  if ("mappedStatus" in patch) row.mapped_status = patch.mappedStatus;
  if ("courierCharge" in patch) row.courier_charge = patch.courierCharge;
  if ("attentionNote" in patch) row.attention_note = patch.attentionNote;
  if ("lastActivity" in patch) row.last_activity = patch.lastActivity;
  if ("lastActivityAt" in patch) row.last_activity_at = patch.lastActivityAt;
  if ("pickupScheduledAt" in patch) row.pickup_scheduled_at = patch.pickupScheduledAt;
  if ("estimatedDelivery" in patch) row.estimated_delivery = patch.estimatedDelivery;
  if ("weightGrams" in patch) row.weight_grams = patch.weightGrams;
  if ("lengthCm" in patch) row.length_cm = patch.lengthCm;
  if ("widthCm" in patch) row.width_cm = patch.widthCm;
  if ("heightCm" in patch) row.height_cm = patch.heightCm;
  return row;
}

export class SupabaseShipmentStore implements ShipmentStore {
  constructor(private readonly client: SupabaseClient<Database>) {}

  async insertShipment(input: NewShipmentInput): Promise<ShipmentRecord> {
    const { data, error } = await this.client
      .from("shipments")
      .insert({
        ...(input.id ? { id: input.id } : {}),
        order_id: input.orderId,
        seller_id: input.sellerId,
        shiprocket_order_id: input.shiprocketOrderId,
        shiprocket_shipment_id: input.shiprocketShipmentId,
        awb_code: input.awbCode,
        courier_name: input.courierName,
        courier_id: input.courierId,
        tracking_url: input.trackingUrl,
        label_url: input.labelUrl,
        manifest_url: input.manifestUrl,
        status: input.status,
        mapped_status: input.mappedStatus,
        courier_charge: input.courierCharge,
        attention_note: input.attentionNote,
        last_activity: input.lastActivity,
        last_activity_at: input.lastActivityAt,
        pickup_scheduled_at: input.pickupScheduledAt,
        estimated_delivery: input.estimatedDelivery,
        weight_grams: input.weightGrams,
        length_cm: input.lengthCm,
        width_cm: input.widthCm,
        height_cm: input.heightCm,
      })
      .select("*")
      .single();

    if (error || !data) {
      throw new Error(error?.message ?? "SHIPMENT_INSERT_FAILED");
    }
    return mapShipmentRow(data);
  }

  async updateShipment(
    id: string,
    patch: ShipmentPatch
  ): Promise<ShipmentRecord | null> {
    const { data, error } = await this.client
      .from("shipments")
      .update(toRowPatch(patch))
      .eq("id", id)
      .select("*")
      .maybeSingle();

    if (error) throw new Error(error.message);
    return data ? mapShipmentRow(data) : null;
  }

  async getShipment(id: string): Promise<ShipmentRecord | null> {
    const { data, error } = await this.client
      .from("shipments")
      .select("*")
      .eq("id", id)
      .maybeSingle();
    if (error) throw new Error(error.message);
    return data ? mapShipmentRow(data) : null;
  }

  async getShipmentByAwB(awb: string): Promise<ShipmentRecord | null> {
    const { data, error } = await this.client
      .from("shipments")
      .select("*")
      .eq("awb_code", awb)
      .maybeSingle();
    if (error) throw new Error(error.message);
    return data ? mapShipmentRow(data) : null;
  }

  async listShipmentsForOrder(orderId: string): Promise<ShipmentRecord[]> {
    const { data, error } = await this.client
      .from("shipments")
      .select("*")
      .eq("order_id", orderId)
      .order("created_at", { ascending: false });
    if (error) throw new Error(error.message);
    return (data ?? []).map(mapShipmentRow);
  }

  async recordEvent(input: ShipmentEventInput): Promise<{ duplicate: boolean }> {
    const { error } = await this.client.from("shipping_events").insert({
      provider: input.provider,
      event_key: input.eventKey,
      shipment_id: input.shipmentId,
      order_id: input.orderId,
      awb: input.awb,
      raw_status: input.rawStatus,
      mapped_status: input.mappedStatus,
      payload: input.payload as Json,
    });

    if (error) {
      // 23505 = unique violation on (provider, event_key): a replay.
      if (error.code === "23505") return { duplicate: true };
      throw new Error(error.message);
    }
    return { duplicate: false };
  }

  async listActiveShipments(
    options: { limit?: number; staleMinutes?: number } = {}
  ): Promise<ShipmentRecord[]> {
    const limit = options.limit ?? 50;
    let query = this.client
      .from("shipments")
      .select("*")
      .not("awb_code", "is", null)
      .not("mapped_status", "in", "(delivered,cancelled)")
      .order("updated_at", { ascending: true })
      .limit(limit);

    if (options.staleMinutes) {
      const cutoff = new Date(
        Date.now() - options.staleMinutes * 60 * 1000
      ).toISOString();
      query = query.lt("updated_at", cutoff);
    }

    const { data, error } = await query;
    if (error) throw new Error(error.message);
    return (data ?? []).map(mapShipmentRow);
  }
}
