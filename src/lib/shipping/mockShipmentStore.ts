/**
 * In-memory shipment store for mock mode (Phase 8E).
 *
 * Mirrors the `shipments` / `shipping_events` tables exactly, including the
 * unique `(provider, event_key)` replay guard — so the webhook idempotency
 * logic behaves identically with or without a database. State lives in the
 * server process (same trade-off as the rest of mock mode).
 *
 * Pure module: importable by Node tests, no env, no `server-only`.
 */

import type { MappedShipmentStatus } from "./statusMap";

export interface ShipmentRecord {
  id: string;
  orderId: string;
  sellerId: string | null;
  shiprocketOrderId: string | null;
  shiprocketShipmentId: string | null;
  awbCode: string | null;
  courierName: string | null;
  courierId: number | null;
  trackingUrl: string | null;
  labelUrl: string | null;
  manifestUrl: string | null;
  /** RAW provider wording, never parsed. */
  status: string;
  mappedStatus: MappedShipmentStatus;
  courierCharge: number | null;
  lastActivity: string | null;
  lastActivityAt: string | null;
  pickupScheduledAt: string | null;
  estimatedDelivery: string | null;
  weightGrams: number;
  lengthCm: number;
  widthCm: number;
  heightCm: number;
  attentionNote: string | null;
  createdAt: string;
  updatedAt: string;
}

export type ShipmentPatch = Partial<Omit<ShipmentRecord, "id" | "createdAt">>;

/** A shipment being created: callers may omit the primary key. */
export type NewShipmentInput = Omit<ShipmentRecord, "id" | "createdAt" | "updatedAt"> & {
  id?: string;
};

export interface ShipmentEventInput {
  provider: string;
  eventKey: string;
  shipmentId: string | null;
  orderId: string | null;
  awb: string | null;
  rawStatus: string | null;
  mappedStatus: string | null;
  payload: Record<string, unknown>;
}

export interface ShipmentStore {
  insertShipment(
    input: NewShipmentInput
  ): Promise<ShipmentRecord>;
  updateShipment(id: string, patch: ShipmentPatch): Promise<ShipmentRecord | null>;
  getShipment(id: string): Promise<ShipmentRecord | null>;
  getShipmentByAwB(awb: string): Promise<ShipmentRecord | null>;
  /** Newest first. */
  listShipmentsForOrder(orderId: string): Promise<ShipmentRecord[]>;
  /** @returns duplicate=true when this event was already recorded. */
  recordEvent(input: ShipmentEventInput): Promise<{ duplicate: boolean }>;
  /** Shipments still moving, oldest update first (polling order). */
  listActiveShipments(options?: {
    limit?: number;
    /** Skip rows updated more recently than this (rate limiting). */
    staleMinutes?: number;
  }): Promise<ShipmentRecord[]>;
}

/** Generates the primary key for a new mock shipment row. */
export function generateShipmentId(): string {
  return `mock-shipment-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

interface PersistedState {
  shipments: ShipmentRecord[];
  eventKeys: string[];
}

function hasLocalStorage(): boolean {
  return typeof window !== "undefined" && typeof localStorage !== "undefined";
}

export class MockShipmentStore implements ShipmentStore {
  private readonly shipments = new Map<string, ShipmentRecord>();
  private readonly events = new Set<string>();
  private readonly storageKey: string | null;

  /**
   * @param storageKey when set (browser) the store round-trips through
   * localStorage so a mock shipment survives page reloads — mirroring how
   * mock orders persist. Without it (server, tests) state is in-memory.
   */
  constructor(storageKey: string | null = null) {
    this.storageKey = storageKey;
    this.load();
  }

  private load(): void {
    if (!this.storageKey || !hasLocalStorage()) return;
    try {
      const raw = localStorage.getItem(this.storageKey);
      if (!raw) return;
      const state = JSON.parse(raw) as PersistedState;
      this.shipments.clear();
      this.events.clear();
      for (const record of state.shipments ?? []) this.shipments.set(record.id, record);
      for (const key of state.eventKeys ?? []) this.events.add(key);
    } catch {
      // Corrupt payload: start fresh rather than crash the demo.
    }
  }

  private save(): void {
    if (!this.storageKey || !hasLocalStorage()) return;
    try {
      const state: PersistedState = {
        shipments: [...this.shipments.values()],
        eventKeys: [...this.events],
      };
      localStorage.setItem(this.storageKey, JSON.stringify(state));
    } catch {
      // Storage full/unavailable: in-memory state still works this session.
    }
  }

  async insertShipment(input: NewShipmentInput): Promise<ShipmentRecord> {
    this.load();
    const now = new Date().toISOString();
    const record: ShipmentRecord = {
      ...input,
      id: input.id ?? generateShipmentId(),
      createdAt: now,
      updatedAt: now,
    };
    this.shipments.set(record.id, record);
    this.save();
    return record;
  }

  async updateShipment(
    id: string,
    patch: ShipmentPatch
  ): Promise<ShipmentRecord | null> {
    this.load();
    const existing = this.shipments.get(id);
    if (!existing) return null;
    const updated: ShipmentRecord = {
      ...existing,
      ...patch,
      id: existing.id,
      createdAt: existing.createdAt,
      updatedAt: new Date().toISOString(),
    };
    this.shipments.set(id, updated);
    this.save();
    return updated;
  }

  async getShipment(id: string): Promise<ShipmentRecord | null> {
    this.load();
    return this.shipments.get(id) ?? null;
  }

  async getShipmentByAwB(awb: string): Promise<ShipmentRecord | null> {
    this.load();
    for (const record of this.shipments.values()) {
      if (record.awbCode === awb) return record;
    }
    return null;
  }

  async listShipmentsForOrder(orderId: string): Promise<ShipmentRecord[]> {
    this.load();
    return [...this.shipments.values()]
      .filter((record) => record.orderId === orderId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  async recordEvent(input: ShipmentEventInput): Promise<{ duplicate: boolean }> {
    this.load();
    const key = `${input.provider}:${input.eventKey}`;
    if (this.events.has(key)) return { duplicate: true };
    this.events.add(key);
    this.save();
    return { duplicate: false };
  }

  async listActiveShipments(
    options: { limit?: number; staleMinutes?: number } = {}
  ): Promise<ShipmentRecord[]> {
    this.load();
    const limit = options.limit ?? 50;
    const staleBefore = options.staleMinutes
      ? Date.now() - options.staleMinutes * 60 * 1000
      : null;

    return [...this.shipments.values()]
      .filter(
        (record) =>
          record.awbCode !== null &&
          record.mappedStatus !== "delivered" &&
          record.mappedStatus !== "cancelled" &&
          (staleBefore === null ||
            new Date(record.updatedAt).getTime() <= staleBefore)
      )
      .sort((a, b) => a.updatedAt.localeCompare(b.updatedAt))
      .slice(0, limit);
  }

  /** Test helper: wipes all mock shipments and events. */
  reset(): void {
    this.shipments.clear();
    this.events.clear();
    this.save();
  }
}
