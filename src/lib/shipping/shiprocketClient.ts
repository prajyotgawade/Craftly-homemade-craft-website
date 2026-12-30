/**
 * Shiprocket API client (Phase 8E) — the only module that talks HTTP.
 *
 * Deliberately NOT marked `server-only`: it holds no credentials of its own
 * (they arrive via constructor from `config.ts`, which is server-only) and
 * must stay importable by the Node test runner so the token cache, the
 * 401-refresh path and payload building can be tested with a mock fetch.
 *
 * Endpoints follow the current official docs
 * (https://apiv2.shiprocket.in/v1/external):
 *   POST /auth/login                      → Bearer token, valid 240 hours
 *   GET  /courier/serviceability/         → courier offers for a lane
 *   POST /orders/create/adhoc             → order_id + shipment_id
 *   POST /courier/assign/awb              → awb_code (spends wallet balance)
 *   POST /courier/generate/pickup         → pickup booked
 *   POST /courier/generate/label          → label_url (AWB required first)
 *   POST /courier/generate/manifest       → manifest_url
 *   GET  /courier/track/awb/{awb}         → scans + current status
 *   POST /orders/cancel                   → cancel by order id
 *
 * Rules enforced here:
 *   * token cached in memory with expiry, refreshed before it lapses,
 *   * a 401 mid-flight forces ONE fresh login and ONE retry, never more,
 *   * provider errors become `ShippingApiError` with a friendly `code`,
 *   * no log line ever contains the token, password or full payload.
 */

import type {
  AssignCourierResult,
  CourierOption,
  CreateShipmentOrderInput,
  CreateShipmentResult,
  PickupResult,
  ServiceabilityResult,
  ShippingDocument,
  ShippingService,
  TrackActivity,
  TrackResult,
} from "./types";
import { buildTrackingUrl } from "./types";

/** Friendly, stable error codes surfaced to the admin UI. */
export type ShippingErrorCode =
  | "PINCODE_NOT_SERVICEABLE"
  | "INSUFFICIENT_BALANCE"
  | "AUTH_FAILED"
  | "PICKUP_LOCATION_INVALID"
  | "WEIGHT_INVALID"
  | "ADDRESS_INVALID"
  | "RATE_LIMITED"
  | "NETWORK_ERROR"
  | "API_ERROR";

export class ShippingApiError extends Error {
  readonly code: ShippingErrorCode;
  readonly status: number | null;

  constructor(code: ShippingErrorCode, message: string, status: number | null = null) {
    super(message);
    this.name = "ShippingApiError";
    this.code = code;
    this.status = status;
  }
}

export type FetchImpl = (url: string, init?: RequestInit) => Promise<Response>;

export interface ShiprocketClientOptions {
  email: string;
  password: string;
  apiBase?: string;
  /** Injectable for tests; defaults to global fetch. */
  fetchImpl?: FetchImpl;
  /** Token lifetime (docs: 240 hours). Overridable for tests. */
  tokenTtlMs?: number;
  /** Refresh this long before expiry (default 1 hour). */
  tokenRefreshMarginMs?: number;
}

const DEFAULT_API_BASE = "https://apiv2.shiprocket.in/v1/external";
const DEFAULT_TOKEN_TTL_MS = 240 * 60 * 60 * 1000; // 240 hours
const DEFAULT_REFRESH_MARGIN_MS = 60 * 60 * 1000; // 1 hour

interface CachedToken {
  token: string;
  expiresAt: number;
}

/** Maps a raw provider message to one of our friendly codes. */
export function mapShippingError(
  message: string,
  status: number | null
): ShippingApiError {
  const text = (message || "").toLowerCase();

  if (/pincode|postcode|postal code/.test(text) && /serviceab|not deliver|undeliverable/.test(text)) {
    return new ShippingApiError(
      "PINCODE_NOT_SERVICEABLE",
      "Pincode not serviceable by any courier for this pickup.",
      status
    );
  }
  if (/insufficient|wallet balance|balance (is )?(low|insufficient)|not enough/.test(text)) {
    return new ShippingApiError(
      "INSUFFICIENT_BALANCE",
      "Insufficient Shiprocket wallet balance — top up before booking.",
      status
    );
  }
  if (status === 401 || /invalid (email|username|password|credentials)|unauthorized/.test(text)) {
    return new ShippingApiError(
      "AUTH_FAILED",
      "Shiprocket login failed — check the API user email and password.",
      status
    );
  }
  if (/pickup/.test(text) && /location|address/.test(text) && /invalid|not (found|exist)|does not/.test(text)) {
    return new ShippingApiError(
      "PICKUP_LOCATION_INVALID",
      "Pickup location does not match any saved address in Shiprocket.",
      status
    );
  }
  if (/weight/.test(text) && /invalid|exceed|must be/.test(text)) {
    return new ShippingApiError(
      "WEIGHT_INVALID",
      "Package weight is outside the courier's allowed limits.",
      status
    );
  }
  if (/address/.test(text) && /invalid|missing|required/.test(text)) {
    return new ShippingApiError(
      "ADDRESS_INVALID",
      "The delivery address is incomplete or invalid.",
      status
    );
  }
  if (status === 429) {
    return new ShippingApiError(
      "RATE_LIMITED",
      "Shiprocket is rate limiting requests — try again in a minute.",
      status
    );
  }
  return new ShippingApiError(
    "API_ERROR",
    message.trim().slice(0, 200) || "Shiprocket request failed.",
    status
  );
}

/** Reads a provider error body into a readable message. */
async function readErrorMessage(response: Response): Promise<string> {
  try {
    const body = (await response.json()) as Record<string, unknown>;
    if (typeof body?.message === "string") return body.message;
    if (Array.isArray(body?.errors)) {
      return body.errors
        .map((entry) =>
          typeof entry === "string"
            ? entry
            : String((entry as { message?: string })?.message ?? "")
        )
        .filter(Boolean)
        .join("; ");
    }
    if (typeof body?.error === "string") return body.error;
  } catch {
    // Non-JSON body: fall through to the status text.
  }
  return response.statusText || `HTTP ${response.status}`;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function asNumber(value: unknown): number | null {
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function asString(value: unknown): string | null {
  if (typeof value === "string" && value.trim()) return value.trim();
  if (typeof value === "number") return String(value);
  return null;
}

/** "YYYY-MM-DD HH:mm" in IST — the format /orders/create/adhoc expects. */
export function formatOrderDate(date: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(date);
  const get = (type: string) =>
    parts.find((part) => part.type === type)?.value ?? "00";
  return `${get("year")}-${get("month")}-${get("day")} ${get("hour")}:${get("minute")}`;
}

function splitName(fullName: string): { first: string; last: string } {
  const trimmed = fullName.trim().replace(/\s+/g, " ");
  const space = trimmed.indexOf(" ");
  if (space === -1) return { first: trimmed, last: "" };
  return { first: trimmed.slice(0, space), last: trimmed.slice(space + 1) };
}

/** grams → kilograms with Shiprocket's 0.5 kg floor. */
export function weightKg(weightGrams: number): number {
  return Math.max(0.5, Math.round((weightGrams / 1000) * 100) / 100);
}

/**
 * Builds the POST /orders/create/adhoc body. The declared value
 * (`sub_total`) is always computed from the order's own items — never from
 * anything the browser could have sent.
 */
export function buildAdhocPayload(input: CreateShipmentOrderInput, orderDate: string) {
  const { first, last } = splitName(input.address.fullName);
  const subTotal = input.items.reduce(
    (sum, item) => sum + item.units * item.unitPrice,
    0
  );

  return {
    order_id: input.orderNumber,
    order_date: orderDate,
    pickup_location: input.pickupLocation,
    billing_customer_name: first,
    billing_last_name: last,
    billing_address: input.address.addressLine1,
    billing_address_2: input.address.addressLine2 ?? input.address.landmark ?? "",
    billing_city: input.address.city,
    billing_state: input.address.state,
    billing_pincode: input.address.pincode,
    billing_country: "India",
    billing_email: input.email,
    billing_phone: input.address.phone,
    shipping_is_billing: true,
    order_items: input.items.map((item) => ({
      name: item.name,
      sku: item.sku,
      units: item.units,
      selling_price: item.unitPrice,
    })),
    payment_method: "Prepaid",
    sub_total: subTotal,
    length: input.lengthCm,
    breadth: input.widthCm,
    height: input.heightCm,
    weight: weightKg(input.weightGrams),
  };
}

export class ShiprocketClient {
  private readonly email: string;
  private readonly password: string;
  private readonly apiBase: string;
  private readonly fetchImpl: FetchImpl;
  private readonly tokenTtlMs: number;
  private readonly tokenRefreshMarginMs: number;
  private cached: CachedToken | null = null;

  constructor(options: ShiprocketClientOptions) {
    this.email = options.email;
    this.password = options.password;
    this.apiBase = (options.apiBase ?? DEFAULT_API_BASE).replace(/\/$/, "");
    this.fetchImpl =
      options.fetchImpl ?? ((url, init) => fetch(url, init));
    this.tokenTtlMs = options.tokenTtlMs ?? DEFAULT_TOKEN_TTL_MS;
    this.tokenRefreshMarginMs =
      options.tokenRefreshMarginMs ?? DEFAULT_REFRESH_MARGIN_MS;
  }

  /** Drops the cached token (tests, and forced refreshes). */
  resetToken(): void {
    this.cached = null;
  }

  private async login(): Promise<string> {
    let response: Response;
    try {
      response = await this.fetchImpl(`${this.apiBase}/auth/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: this.email, password: this.password }),
      });
    } catch {
      throw new ShippingApiError(
        "NETWORK_ERROR",
        "Could not reach Shiprocket — check the server's network access."
      );
    }

    if (!response.ok) {
      throw mapShippingError(await readErrorMessage(response), response.status);
    }

    const body = (await response.json()) as Record<string, unknown>;
    const token = asString(body.token) ?? asString((body.data as Record<string, unknown>)?.token);
    if (!token) {
      throw new ShippingApiError(
        "AUTH_FAILED",
        "Shiprocket login returned no token — check the API user credentials."
      );
    }
    return token;
  }

  /** Cached token, logging in when missing or inside the refresh margin. */
  private async ensureToken(force = false): Promise<string> {
    if (
      !force &&
      this.cached &&
      this.cached.expiresAt - this.tokenRefreshMarginMs > Date.now()
    ) {
      return this.cached.token;
    }
    const token = await this.login();
    this.cached = { token, expiresAt: Date.now() + this.tokenTtlMs };
    return token;
  }

  /**
   * Authenticated JSON request. A 401 invalidates the cached token, logs in
   * once more and retries exactly once — never in a loop.
   */
  private async request<T>(
    path: string,
    init: { method?: "GET" | "POST"; body?: unknown } = {},
    allowRetry = true
  ): Promise<T> {
    const token = await this.ensureToken();
    const method = init.method ?? "GET";

    let response: Response;
    try {
      response = await this.fetchImpl(`${this.apiBase}${path}`, {
        method,
        headers: {
          Authorization: `Bearer ${token}`,
          ...(init.body !== undefined
            ? { "Content-Type": "application/json" }
            : {}),
        },
        body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
      });
    } catch {
      throw new ShippingApiError(
        "NETWORK_ERROR",
        "Could not reach Shiprocket — check the server's network access."
      );
    }

    if (response.status === 401 && allowRetry) {
      this.cached = null;
      await this.ensureToken(true);
      return this.request<T>(path, init, false);
    }

    if (!response.ok) {
      throw mapShippingError(await readErrorMessage(response), response.status);
    }

    return (await response.json()) as T;
  }

  async authenticate(): Promise<void> {
    this.cached = null;
    await this.ensureToken();
  }

  async serviceability(input: {
    pickupPincode: string;
    deliveryPincode: string;
    weightGrams: number;
    cod?: boolean;
  }): Promise<ServiceabilityResult> {
    const query =
      `?pickup_postcode=${encodeURIComponent(input.pickupPincode)}` +
      `&delivery_postcode=${encodeURIComponent(input.deliveryPincode)}` +
      `&weight=${weightKg(input.weightGrams)}` +
      `&cod=${input.cod ? 1 : 0}`;

    const body = await this.request<Record<string, unknown>>(
      `/courier/serviceability/${query}`
    );

    const data = isRecord(body.data) ? body.data : {};
    const raw = Array.isArray(data.available_courier_companies)
      ? data.available_courier_companies
      : [];

    const couriers: CourierOption[] = [];
    for (const entry of raw) {
      if (!isRecord(entry)) continue;
      const courierId = asNumber(entry.id);
      if (courierId === null) continue;
      couriers.push({
        courierId,
        courierName: asString(entry.courier_name) ?? "Courier",
        rate: asNumber(entry.rate) ?? 0,
        estimatedDays: asNumber(entry.estimated_delivery_days),
        etd: asString(entry.etd),
        codAvailable: entry.cod === 1 || entry.cod === true || entry.cod === "1",
      });
    }

    if (couriers.length === 0 && typeof body.message === "string") {
      // Shiprocket reports an unserviceable lane as a message, not an error.
      throw mapShippingError(String(body.message), 200);
    }

    return { available: couriers.length > 0, couriers };
  }

  async createAdhocOrder(
    input: CreateShipmentOrderInput
  ): Promise<CreateShipmentResult> {
    const body = await this.request<Record<string, unknown>>(
      "/orders/create/adhoc",
      { method: "POST", body: buildAdhocPayload(input, formatOrderDate()) }
    );

    const data = isRecord(body.data) ? body.data : body;
    const shiprocketOrderId = asString(data.order_id) ?? asString(data.id);
    const shipmentId = asString(data.shipment_id);
    if (!shiprocketOrderId || !shipmentId) {
      throw new ShippingApiError(
        "API_ERROR",
        "Shiprocket created the order but returned no shipment id."
      );
    }
    return { shiprocketOrderId, shipmentId };
  }

  async assignAwb(
    shipmentId: string,
    courierId?: number
  ): Promise<AssignCourierResult> {
    const payload: Record<string, unknown> = { shipment_id: toShipmentId(shipmentId) };
    if (courierId !== undefined) payload.courier_id = courierId;

    const body = await this.request<Record<string, unknown>>(
      "/courier/assign/awb",
      { method: "POST", body: payload }
    );

    const data = isRecord(body.data) ? body.data : body;
    const awbCode = asString(data.awb_code) ?? asString(data.awb);
    const courierName = asString(data.courier_name) ?? "Courier";
    if (!awbCode) {
      throw new ShippingApiError(
        "API_ERROR",
        "Shiprocket did not return an AWB for this shipment."
      );
    }

    return {
      awbCode,
      courierName,
      courierId: asNumber(data.courier_id) ?? courierId ?? null,
      trackingUrl: buildTrackingUrl(awbCode),
      charge: asNumber(data.courier_charge) ?? asNumber(data.charge),
    };
  }

  async generatePickup(shipmentId: string): Promise<PickupResult> {
    const body = await this.request<Record<string, unknown>>(
      "/courier/generate/pickup",
      { method: "POST", body: { shipment_id: [toShipmentId(shipmentId)] } }
    );
    const status = asString(body.status);
    return { scheduled: body.status === 1 || status === "1" || status === "success" };
  }

  async generateLabel(shipmentId: string): Promise<ShippingDocument> {
    const body = await this.request<Record<string, unknown>>(
      "/courier/generate/label",
      { method: "POST", body: { shipment_id: [toShipmentId(shipmentId)] } }
    );
    const url = asString(body.label_url);
    if (!url) {
      throw new ShippingApiError(
        "API_ERROR",
        "No label yet — assign an AWB first."
      );
    }
    return { url };
  }

  async generateManifest(shipmentId: string): Promise<ShippingDocument> {
    const body = await this.request<Record<string, unknown>>(
      "/courier/generate/manifest",
      { method: "POST", body: { shipment_id: [toShipmentId(shipmentId)] } }
    );
    const url = asString(body.manifest_url);
    if (!url) {
      throw new ShippingApiError("API_ERROR", "Shiprocket returned no manifest.");
    }
    return { url };
  }

  async cancelOrders(shiprocketOrderIds: string[]): Promise<{ cancelled: boolean }> {
    const body = await this.request<Record<string, unknown>>("/orders/cancel", {
      method: "POST",
      body: { ids: shiprocketOrderIds },
    });
    const message = asString(body.message)?.toLowerCase() ?? "";
    if (message.includes("not") && message.includes("cancel")) {
      return { cancelled: false };
    }
    return { cancelled: true };
  }

  async track(awb: string): Promise<TrackResult> {
    const body = await this.request<Record<string, unknown>>(
      `/courier/track/awb/${encodeURIComponent(awb)}`
    );

    const data = isRecord(body.data) ? body.data : {};
    const tracking = isRecord(data.tracking_data) ? data.tracking_data : {};
    const shipmentTrack = Array.isArray(tracking.shipment_track)
      ? tracking.shipment_track[0]
      : undefined;
    const rawActivities = Array.isArray(tracking.shipment_track_activities)
      ? tracking.shipment_track_activities
      : [];

    const activities: TrackActivity[] = rawActivities
      .filter(isRecord)
      .map((entry) => ({
        status: asString(entry["sr-status"]) ?? asString(entry.status) ?? "",
        label:
          asString(entry["sr-status-label"]) ??
          asString(entry.activity) ??
          "",
        location: asString(entry.location) ?? undefined,
        at: asString(entry.updated_at) ?? asString(entry.date) ?? undefined,
      }))
      .filter((entry) => Boolean(entry.status || entry.label));

    const currentStatus =
      (isRecord(shipmentTrack) && asString(shipmentTrack.current_status)) ||
      activities[0]?.status ||
      "UNKNOWN";

    return {
      status: currentStatus,
      statusLabel:
        activities[0]?.label ??
        (isRecord(shipmentTrack) ? asString(shipmentTrack.current_status) : null),
      etd: isRecord(shipmentTrack) ? asString(shipmentTrack.etd) : null,
      activities,
    };
  }
}

/** Shiprocket's shipment ids are numeric; keep them as numbers on the wire. */
function toShipmentId(shipmentId: string): number | string {
  const n = Number(shipmentId);
  return Number.isFinite(n) && String(n) === shipmentId.trim() ? n : shipmentId;
}

/**
 * The `ShippingService` implementation backed by the real API.
 * `getShippingService()` in service.ts decides when to construct it.
 */
export class ShiprocketShippingService implements ShippingService {
  private readonly client: ShiprocketClient;
  private readonly pickupPincode: string;
  private readonly pickupLocation: string;

  constructor(options: {
    email: string;
    password: string;
    apiBase?: string;
    pickupPincode: string;
    pickupLocation: string;
    fetchImpl?: FetchImpl;
  }) {
    this.client = new ShiprocketClient({
      email: options.email,
      password: options.password,
      apiBase: options.apiBase,
      fetchImpl: options.fetchImpl,
    });
    this.pickupPincode = options.pickupPincode;
    this.pickupLocation = options.pickupLocation;
  }

  authenticate(): Promise<void> {
    return this.client.authenticate();
  }

  checkServiceability(input: {
    pickupPincode?: string;
    deliveryPincode: string;
    weightGrams: number;
    cod?: boolean;
  }): Promise<ServiceabilityResult> {
    return this.client.serviceability({
      pickupPincode: input.pickupPincode ?? this.pickupPincode,
      deliveryPincode: input.deliveryPincode,
      weightGrams: input.weightGrams,
      cod: input.cod,
    });
  }

  createShipment(order: CreateShipmentOrderInput): Promise<CreateShipmentResult> {
    return this.client.createAdhocOrder({
      ...order,
      pickupLocation: order.pickupLocation || this.pickupLocation,
    });
  }

  assignCourier(shipmentId: string, courierId?: number): Promise<AssignCourierResult> {
    return this.client.assignAwb(shipmentId, courierId);
  }

  generatePickup(shipmentId: string): Promise<PickupResult> {
    return this.client.generatePickup(shipmentId);
  }

  getLabel(shipmentId: string): Promise<ShippingDocument> {
    return this.client.generateLabel(shipmentId);
  }

  getManifest(shipmentId: string): Promise<ShippingDocument> {
    return this.client.generateManifest(shipmentId);
  }

  async cancelShipment(input: {
    shiprocketOrderId?: string;
    awb?: string;
  }): Promise<{ cancelled: boolean }> {
    if (!input.shiprocketOrderId) return { cancelled: false };
    return this.client.cancelOrders([input.shiprocketOrderId]);
  }

  track(awb: string): Promise<TrackResult> {
    return this.client.track(awb);
  }
}
