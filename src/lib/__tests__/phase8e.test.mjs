import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

/**
 * Phase 8E — Shiprocket shipping behind the ShippingService interface.
 *
 * Covers the rules the security review cares about:
 *   * status mapping (RTO never reads as delivered, forward-only order
 *     movement, one legal step at a time),
 *   * webhook authentication (constant-time token compare, both header
 *     spellings) and payload parsing,
 *   * idempotency (every event stored once — replays are no-ops),
 *   * permissions (admin any / seller own / customer never),
 *   * address normalisation (10-digit phone, 6-digit pincode),
 *   * token caching + 401 single-retry with an injected mock HTTP client,
 *   * serviceability caching + rate limiting,
 *   * and the SQL/route contracts that cannot be unit tested without a
 *     database (server-only config, constant-time route, migration 007).
 *
 * Only pure modules are imported: anything marked `server-only` throws when
 * loaded outside a React Server bundle, so those guarantees are asserted
 * against the shipped source instead.
 */

const statusMap = await import("../shipping/statusMap.ts");
const webhook = await import("../shipping/webhook.ts");
const address = await import("../shipping/address.ts");
const serviceability = await import("../shipping/serviceability.ts");
const sync = await import("../shipping/sync.ts");
const { MockShipmentStore } = await import("../shipping/mockShipmentStore.ts");
const permissions = await import("../shipping/permissions.ts");
const courierSelect = await import("../shipping/courierSelect.ts");
const client = await import("../shipping/shiprocketClient.ts");
const mockService = await import("../shipping/mockService.ts");
const orderProfile = await import("../shipping/orderProfile.ts");
const mockPdf = await import("../shipping/mockPdf.ts");
const shippingTypes = await import("../shipping/types.ts");

const ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../../.."
);

function readProjectFile(relativePath) {
  return readFileSync(path.join(ROOT, relativePath), "utf8");
}

function jsonResponse(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

/* --------------------------------------------------------- status mapping */

test("status mapping: forward statuses map, RTO never reads as delivered", () => {
  const cases = [
    ["OUT FOR DELIVERY", "out_for_delivery", "out_for_delivery"],
    ["Delivered", "delivered", "delivered"],
    ["IN TRANSIT", "shipped", "shipped"],
    ["PICKED UP", "shipped", "shipped"],
    ["LABEL GENERATED", "shipped", "shipped"],
    // Returns / failures are classified BEFORE the generic "delivered".
    ["RTO DELIVERED", "needs_attention", null],
    ["DELIVERY ATTEMPTED - CUSTOMER UNAVAILABLE", "needs_attention", null],
    ["CUSTOMER REFUSED", "needs_attention", null],
    ["CANCELLED BY CUSTOMER", "needs_attention", null],
    // "Delayed" only slows the order down — the parcel keeps moving.
    ["DELAYED", "shipped", "shipped"],
  ];

  for (const [label, mapped, orderStatus] of cases) {
    const result = statusMap.mapShiprocketStatus({ label });
    assert.equal(result.mapped, mapped, `label: ${label}`);
    assert.equal(result.orderStatus, orderStatus, `order status for: ${label}`);
  }
});

test("status ids are only a fallback when wording is missing", () => {
  assert.equal(statusMap.mapShiprocketStatus({ statusId: 18 }).mapped, "shipped");
  assert.equal(statusMap.mapShiprocketStatus({ statusId: "6" }).mapped, "shipped");
  assert.equal(statusMap.mapShiprocketStatus({}).mapped, "unknown");
  // The label the dashboard shows always wins over the id.
  assert.equal(
    statusMap.mapShiprocketStatus({ label: "OUT FOR DELIVERY", statusId: 18 }).mapped,
    "out_for_delivery"
  );
  assert.equal(statusMap.orderStatusFor("needs_attention"), null);
  assert.equal(statusMap.orderStatusFor("delivered"), "delivered");
});

test("order paths step forward one legal transition at a time", () => {
  assert.deepEqual(
    statusMap.pathToOrderStatus("confirmed", "delivered"),
    ["packed", "shipped", "delivered"]
  );
  assert.deepEqual(statusMap.pathToOrderStatus("shipped", "delivered"), ["delivered"]);
  assert.deepEqual(
    statusMap.pathToOrderStatus("confirmed", "shipped"),
    ["packed", "shipped"]
  );
  assert.deepEqual(
    statusMap.pathToOrderStatus("shipped", "out_for_delivery"),
    ["out_for_delivery"]
  );
  // Backwards and already-there are handled explicitly.
  assert.equal(statusMap.pathToOrderStatus("delivered", "shipped"), null);
  assert.equal(statusMap.pathToOrderStatus("cancelled", "shipped"), null);
  assert.deepEqual(statusMap.pathToOrderStatus("confirmed", "confirmed"), []);
});

test("shipment statuses never regress", () => {
  assert.equal(statusMap.shouldAdvanceShipment("booked", "shipped"), true);
  assert.equal(statusMap.shouldAdvanceShipment("shipped", "booked"), false);
  assert.equal(statusMap.shouldAdvanceShipment("delivered", "out_for_delivery"), false);
  assert.equal(statusMap.shouldAdvanceShipment("out_for_delivery", "needs_attention"), true);
  assert.equal(statusMap.shouldAdvanceShipment("needs_attention", "delivered"), true);
  assert.equal(statusMap.needsAttention("needs_attention"), true);
  assert.equal(statusMap.needsAttention("cancelled"), true);
  assert.equal(statusMap.isActiveShipmentStatus("delivered"), false);
  assert.equal(statusMap.isActiveShipmentStatus("shipped"), true);
});

/* ------------------------------------------------------- webhook security */

test("webhook token: constant-time compare, missing never matches", () => {
  const token = "s3cret-webhook-token";
  assert.equal(webhook.verifyWebhookToken(token, token), true);
  assert.equal(webhook.verifyWebhookToken("s3cret-webhook-toke", token), false);
  assert.equal(webhook.verifyWebhookToken("wrong", token), false);
  assert.equal(webhook.verifyWebhookToken(null, token), false);
  assert.equal(webhook.verifyWebhookToken(undefined, token), false);
  assert.equal(webhook.verifyWebhookToken(token, null), false);
  // Empty secrets never validate each other.
  assert.equal(webhook.verifyWebhookToken("", ""), false);
});

test("webhook token is read from x-api-key or the legacy header", () => {
  assert.equal(webhook.extractWebhookToken(new Headers({ "x-api-key": "abc" })), "abc");
  assert.equal(
    webhook.extractWebhookToken(new Headers({ "x-webhook-token": "xyz" })),
    "xyz"
  );
  assert.equal(webhook.extractWebhookToken(new Headers()), null);
});

test("webhook payload parsing: documented shape, scans fallback, irrelevant events", () => {
  const parsed = webhook.parseShiprocketWebhook({
    awb: "1234567890",
    order_id: "TEST-1001",
    current_status: "OUT FOR DELIVERY",
    current_status_id: 11,
    current_timestamp: "2026-12-10T10:00:00Z",
    etd: "2026-12-12",
  });
  assert.equal(parsed.awb, "1234567890");
  assert.equal(parsed.orderNumber, "TEST-1001");
  assert.equal(parsed.label, "OUT FOR DELIVERY");
  assert.equal(parsed.statusId, 11);
  assert.equal(parsed.timestamp, "2026-12-10T10:00:00Z");
  assert.equal(parsed.etd, "2026-12-12");

  // Newest scan carries the wording when current_status is absent.
  const fromScans = webhook.parseShiprocketWebhook({
    awb_code: "999",
    scans: [
      { "sr-status": 6, "sr-status-label": "IN TRANSIT", activity: "Arrived at hub" },
    ],
  });
  assert.equal(fromScans.awb, "999");
  assert.equal(fromScans.label, "IN TRANSIT");
  assert.equal(fromScans.statusId, 6);
  assert.equal(fromScans.activity, "Arrived at hub");

  // No AWB → acknowledged safely; garbage → null.
  assert.equal(webhook.parseShiprocketWebhook({ current_status: "DELIVERED" }), null);
  assert.equal(webhook.parseShiprocketWebhook("not an object"), null);
  assert.equal(webhook.parseShiprocketWebhook(null), null);
  assert.equal(webhook.parseShiprocketWebhook([1, 2, 3]), null);
});

/* ------------------------------------------------------------ permissions */

test("shipping permissions: admin any, seller own orders only, customer never", () => {
  assert.equal(permissions.canManageShipments("admin", true, false), true);
  assert.equal(permissions.canManageShipments("seller", true, true), true);
  // Seller must BOTH read the order (RLS) AND own items inside it.
  assert.equal(permissions.canManageShipments("seller", true, false), false);
  assert.equal(permissions.canManageShipments("seller", false, true), false);
  // Customers are denied even when the order is theirs and visible.
  assert.equal(permissions.canManageShipments("customer", true, false), false);
  assert.equal(permissions.canManageShipments("customer", true, true), false);
  assert.equal(permissions.canManageShipments("admin", false, false), false);
});

/* ---------------------------------------------------------- address rules */

test("address normalisation: phone 10 digits, pincode 6 digits", () => {
  assert.equal(address.normalizePhone("+91 98765-43210"), "9876543210");
  assert.equal(address.normalizePhone("0 98765 43210"), "9876543210");
  assert.equal(address.isValidPhone("9876543210"), true);
  assert.equal(address.isValidPhone("12345"), false);
  assert.equal(address.isValidPhone("98765432101"), false);

  assert.equal(address.normalizePincode("560 001"), "560001");
  assert.equal(address.isValidPincode("560001"), true);
  assert.equal(address.isValidPincode("056001"), false); // leading zero
  assert.equal(address.isValidPincode("56001"), false); // too short
});

test("address validation collects friendly errors in field order", () => {
  const missing = address.normalizeAddress({ fullName: "Asha" });
  assert.equal(missing.ok, false);
  assert.equal(
    address.firstAddressError(missing.errors),
    "Enter a valid 10-digit Indian mobile number."
  );

  const empty = address.normalizeAddress({});
  assert.equal(empty.ok, false);
  assert.equal(address.firstAddressError(empty.errors), "Enter the recipient's name.");
  assert.equal(address.firstAddressError({}), null);

  const good = address.normalizeAddress({
    fullName: "  Asha   Kumar ",
    phone: "+91 98765 43210",
    addressLine1: "12, Stage Layout",
    city: "Bengaluru",
    state: "Karnataka",
    pincode: "560 001",
  });
  assert.equal(good.ok, true);
  assert.equal(good.address.fullName, "Asha Kumar");
  assert.equal(good.address.phone, "9876543210");
  assert.equal(good.address.pincode, "560001");
  assert.equal(address.firstAddressError(good.errors), null);
});

/* ------------------------------------------------- sync engine (the core) */

function shipmentInput(overrides = {}) {
  return {
    orderId: "order-1",
    sellerId: null,
    shiprocketOrderId: "SR-1",
    shiprocketShipmentId: "ship-1",
    awbCode: "AWB123",
    courierName: "Delhivery Surface",
    courierId: 401,
    trackingUrl: "https://shiprocket.co/tracking/AWB123",
    labelUrl: null,
    manifestUrl: null,
    status: "AWB ASSIGNED",
    mappedStatus: "booked",
    courierCharge: 75,
    attentionNote: null,
    lastActivity: null,
    lastActivityAt: null,
    pickupScheduledAt: null,
    estimatedDelivery: null,
    weightGrams: 600,
    lengthCm: 15,
    widthCm: 12,
    heightCm: 8,
    ...overrides,
  };
}

/** Minimal forward-only order mover (stands in for update_order_status). */
const ORDER_RANK = [
  "pending_payment",
  "payment_verification",
  "confirmed",
  "packed",
  "shipped",
  "out_for_delivery",
  "delivered",
];

function fakeMover(initialStatus) {
  const state = { value: initialStatus };
  return {
    get value() {
      return state.value;
    },
    async getOrderStatus() {
      return state.value;
    },
    async moveOrder(_orderId, target) {
      const from = ORDER_RANK.indexOf(state.value);
      const to = ORDER_RANK.indexOf(target);
      // One legal step at a time, plus shipped → delivered (the transition
      // table in statusMap.ts allows skipping out_for_delivery).
      const singleStep = to === from + 1;
      const shippedToDelivered =
        state.value === "shipped" && target === "delivered";
      if (from === -1 || to === -1 || (!singleStep && !shippedToDelivered)) {
        return { applied: false, error: "invalid_transition" };
      }
      state.value = target;
      return { applied: true };
    },
  };
}

test("sync: every event is stored once — redeliveries are no-ops", async () => {
  const store = new MockShipmentStore();
  await store.insertShipment(shipmentInput());
  const mover = fakeMover("packed");
  const runtime = { store, mover };

  const event = {
    awb: "AWB123",
    label: "OUT FOR DELIVERY",
    timestamp: "2026-12-10T09:00:00Z",
    payload: { awb: "AWB123", current_status: "OUT FOR DELIVERY" },
    rawBody: JSON.stringify({ awb: "AWB123", current_status: "OUT FOR DELIVERY" }),
    source: "webhook",
  };

  const first = await sync.processShippingEvent(runtime, event);
  assert.equal(first.outcome, "applied");
  assert.equal(first.mapped, "out_for_delivery");
  // packed → out_for_delivery travels packed → shipped → out_for_delivery.
  assert.deepEqual(first.appliedSteps, ["shipped", "out_for_delivery"]);

  const replay = await sync.processShippingEvent(runtime, event);
  assert.equal(replay.outcome, "duplicate");
  assert.deepEqual(replay.appliedSteps, []);

  // Exactly one recorded movement and the raw wording stored once.
  const [row] = await store.listShipmentsForOrder("order-1");
  assert.equal(row.status, "OUT FOR DELIVERY");
  assert.equal(row.mappedStatus, "out_for_delivery");
  assert.equal(mover.value, "out_for_delivery");
});

test("sync: unknown events are acknowledged, unknown AWBs are ignored", async () => {
  const runtime = { store: new MockShipmentStore(), mover: fakeMover("shipped") };

  const noAwb = await sync.processShippingEvent(runtime, {
    payload: { event: "something-else" },
    source: "webhook",
  });
  assert.equal(noAwb.outcome, "ignored");

  const unknownAwB = await sync.processShippingEvent(runtime, {
    awb: "NOT-OURS",
    label: "DELIVERED",
    payload: {},
    source: "webhook",
  });
  assert.equal(unknownAwB.outcome, "no_shipment");
});

test("sync: a delivery scan walks the order forward step by step", async () => {
  const store = new MockShipmentStore();
  await store.insertShipment(shipmentInput());
  const mover = fakeMover("confirmed");

  const result = await sync.processShippingEvent({ store, mover }, {
    awb: "AWB123",
    label: "DELIVERED",
    payload: {},
    source: "polling",
  });

  assert.equal(result.outcome, "applied");
  assert.deepEqual(result.appliedSteps, ["packed", "shipped", "delivered"]);
  assert.equal(mover.value, "delivered");

  const [row] = await store.listShipmentsForOrder("order-1");
  assert.equal(row.mappedStatus, "delivered");
  assert.equal(row.status, "DELIVERED");
});

test("sync: backward scans never downgrade the order", async () => {
  const store = new MockShipmentStore();
  await store.insertShipment(
    shipmentInput({ mappedStatus: "delivered", status: "DELIVERED" })
  );
  const mover = fakeMover("delivered");

  const result = await sync.processShippingEvent({ store, mover }, {
    awb: "AWB123",
    label: "IN TRANSIT",
    payload: {},
    source: "polling",
  });

  assert.equal(result.outcome, "applied");
  assert.deepEqual(result.appliedSteps, []); // delivered → shipped is illegal
  assert.equal(mover.value, "delivered");

  const [row] = await store.listShipmentsForOrder("order-1");
  assert.equal(row.mappedStatus, "delivered"); // rank blocks the regression
  assert.equal(row.status, "IN TRANSIT"); // raw wording still recorded
});

test("sync: RTO flags attention without moving the order or touching money", async () => {
  const store = new MockShipmentStore();
  await store.insertShipment(
    shipmentInput({ mappedStatus: "shipped", status: "IN TRANSIT" })
  );
  const mover = fakeMover("shipped");

  const result = await sync.processShippingEvent({ store, mover }, {
    awb: "AWB123",
    label: "RTO DELIVERED",
    payload: {},
    source: "webhook",
  });

  assert.equal(result.mapped, "needs_attention");
  assert.equal(result.needsAttention, true);
  assert.deepEqual(result.appliedSteps, []); // no order movement
  assert.equal(mover.value, "shipped");

  const [row] = await store.listShipmentsForOrder("order-1");
  assert.equal(row.mappedStatus, "needs_attention");
  assert.equal(row.status, "RTO DELIVERED");
});

test("event keys are deterministic and collision-safe", async () => {
  const withStamp = {
    awb: "AWB1",
    label: "IN TRANSIT",
    timestamp: "2026-12-10T10:00:00Z",
    payload: {},
  };
  assert.equal(
    await sync.computeEventKey(withStamp),
    "awb1:in transit:2026-12-10t10:00:00z"
  );
  assert.equal(
    await sync.computeEventKey(withStamp),
    await sync.computeEventKey({ ...withStamp })
  );

  const noStampA = { awb: "AWB1", label: "IN TRANSIT", payload: {}, rawBody: `{"a":1}` };
  const noStampB = { awb: "AWB1", label: "IN TRANSIT", payload: {}, rawBody: `{"a":2}` };
  const keyA = await sync.computeEventKey(noStampA);
  assert.match(keyA, /^hash:[0-9a-f]{64}$/);
  assert.equal(keyA, await sync.computeEventKey({ ...noStampA }));
  assert.notEqual(keyA, await sync.computeEventKey(noStampB));
});

/* ------------------------------------------------- Shiprocket HTTP client */

test("Shiprocket client: token is cached and reused across calls", async () => {
  let logins = 0;
  const seenAuth = [];
  const fetchImpl = async (url, init) => {
    if (url.endsWith("/auth/login")) {
      logins += 1;
      return jsonResponse({ token: `token-${logins}` });
    }
    seenAuth.push(init?.headers?.Authorization);
    return jsonResponse({ status: "success" });
  };

  const shiprocket = new client.ShiprocketClient({
    email: "api@example.com",
    password: "secret",
    fetchImpl,
    tokenTtlMs: 60_000,
    tokenRefreshMarginMs: 0,
  });

  await shiprocket.generatePickup("1");
  await shiprocket.generatePickup("2");

  assert.equal(logins, 1); // second call reused the cached token
  assert.deepEqual(seenAuth, ["Bearer token-1", "Bearer token-1"]);
});

test("Shiprocket client: an expired token is refreshed before use", async () => {
  let logins = 0;
  const fetchImpl = async (url) => {
    if (url.endsWith("/auth/login")) {
      logins += 1;
      return jsonResponse({ token: `token-${logins}` });
    }
    return jsonResponse({ status: "success" });
  };

  const shiprocket = new client.ShiprocketClient({
    email: "api@example.com",
    password: "secret",
    fetchImpl,
    tokenTtlMs: 25, // expires almost immediately
    tokenRefreshMarginMs: 0,
  });

  await shiprocket.generatePickup("1");
  await new Promise((resolve) => setTimeout(resolve, 40));
  await shiprocket.generatePickup("2");
  assert.equal(logins, 2);
});

test("Shiprocket client: a 401 refreshes the token and retries exactly once", async () => {
  let logins = 0;
  let dataCalls = 0;
  const fetchImpl = async (url) => {
    if (url.endsWith("/auth/login")) {
      logins += 1;
      return jsonResponse({ token: `t${logins}` });
    }
    dataCalls += 1;
    if (dataCalls === 1) return jsonResponse({ message: "Token expired" }, 401);
    return jsonResponse({ status: "success" });
  };

  const shiprocket = new client.ShiprocketClient({
    email: "api@example.com",
    password: "secret",
    fetchImpl,
  });

  const result = await shiprocket.generatePickup("123");
  assert.equal(result.scheduled, true);
  assert.equal(logins, 2); // initial login + one refresh
  assert.equal(dataCalls, 2); // original call + exactly one retry
});

test("Shiprocket client: repeated 401s never become a login loop", async () => {
  let logins = 0;
  const fetchImpl = async (url) => {
    if (url.endsWith("/auth/login")) {
      logins += 1;
      return jsonResponse({ token: `t${logins}` });
    }
    return jsonResponse({ message: "Unauthorized" }, 401);
  };

  const shiprocket = new client.ShiprocketClient({
    email: "api@example.com",
    password: "secret",
    fetchImpl,
  });

  await assert.rejects(
    () => shiprocket.generatePickup("123"),
    (error) =>
      error instanceof client.ShippingApiError && error.code === "AUTH_FAILED"
  );
  assert.equal(logins, 2); // login → 401 → refresh → 401 → give up
});

test("provider errors map to friendly, actionable codes", () => {
  assert.equal(
    client.mapShippingError("Insufficient wallet balance", 402).code,
    "INSUFFICIENT_BALANCE"
  );
  assert.equal(
    client.mapShippingError("Pincode not serviceable by any courier", 200).code,
    "PINCODE_NOT_SERVICEABLE"
  );
  assert.equal(
    client.mapShippingError("Invalid pickup location", 400).code,
    "PICKUP_LOCATION_INVALID"
  );
  assert.equal(client.mapShippingError("rate limited", 429).code, "RATE_LIMITED");
  assert.equal(client.mapShippingError("something odd", 500).code, "API_ERROR");
  assert.equal(
    client.mapShippingError("bad credentials", 401).code,
    "AUTH_FAILED"
  );
});

test("declared value is computed from the order's items — never a client figure", () => {
  const payload = client.buildAdhocPayload(
    {
      orderNumber: "TEST-1001",
      email: "customer@example.com",
      address: {
        fullName: "Asha Kumar",
        phone: "9876543210",
        addressLine1: "12, Stage Layout",
        city: "Bengaluru",
        state: "Karnataka",
        pincode: "560001",
      },
      items: [
        { name: "Brass Lamp", sku: "sku-1", units: 2, unitPrice: 250 },
        { name: "Jute Basket", sku: "sku-2", units: 1, unitPrice: 120 },
      ],
      pickupLocation: "Primary",
      weightGrams: 700,
      lengthCm: 15,
      widthCm: 12,
      heightCm: 8,
    },
    "2026-12-12 10:00"
  );

  assert.equal(payload.sub_total, 620); // 2×250 + 1×120
  assert.equal(payload.payment_method, "Prepaid"); // COD is out of scope
  assert.equal(payload.billing_phone, "9876543210");
  assert.equal(payload.order_items.length, 2);
});

test("weights use Shiprocket's 0.5 kg floor", () => {
  assert.equal(client.weightKg(300), 0.5);
  assert.equal(client.weightKg(1200), 1.2);
});

/* ------------------------------------------- caching + rate limiting */

test("serviceability cache honours its TTL", () => {
  let now = 1_000_000;
  const cache = new serviceability.TtlCache(60_000, 10, () => now);
  cache.set("560001", { available: true, estimatedDays: 3 });
  assert.deepEqual(cache.get("560001"), { available: true, estimatedDays: 3 });

  now += 59_000; // still fresh
  assert.deepEqual(cache.get("560001"), { available: true, estimatedDays: 3 });

  now += 2_000; // past the TTL
  assert.equal(cache.get("560001"), undefined);
  assert.equal(cache.get("never-set"), undefined);
});

test("serviceability cache stays bounded", () => {
  const cache = new serviceability.TtlCache(60_000, 2, () => 0);
  cache.set("a", 1);
  cache.set("b", 2);
  cache.set("c", 3);
  assert.equal(cache.get("a"), undefined); // oldest evicted
  assert.equal(cache.get("b"), 2);
  assert.equal(cache.get("c"), 3);
});

test("pincode checks are rate-limited per caller and recover", () => {
  let now = 0;
  const limiter = new serviceability.SlidingWindowLimiter(3, 60_000, () => now);

  assert.equal(limiter.allow("ip-1"), true);
  assert.equal(limiter.allow("ip-1"), true);
  assert.equal(limiter.allow("ip-1"), true);
  assert.equal(limiter.allow("ip-1"), false); // window full
  assert.equal(limiter.allow("ip-2"), true); // other callers unaffected

  now += 61_000; // window slides past
  assert.equal(limiter.allow("ip-1"), true);
});

test("delivery ETA is the fastest offer, unknown stays unknown", () => {
  const couriers = [
    { courierId: 1, courierName: "A", rate: 200, estimatedDays: 5, etd: null, codAvailable: false },
    { courierId: 2, courierName: "B", rate: 150, estimatedDays: 2, etd: null, codAvailable: false },
  ];
  assert.equal(serviceability.estimateFromCouriers(couriers), 2);
  assert.deepEqual(serviceability.estimateFor(true, couriers), {
    available: true,
    estimatedDays: 2,
  });
  assert.deepEqual(serviceability.estimateFor(false, []), {
    available: false,
    estimatedDays: null,
  });
  assert.deepEqual(serviceability.estimateFor(true, []), {
    available: false,
    estimatedDays: null,
  });
});

/* ------------------------------------------------- courier + mock service */

test("courier selection follows the configured priority", () => {
  const couriers = [
    { courierId: 1, courierName: "Fast", rate: 200, estimatedDays: 1, etd: null, codAvailable: false },
    { courierId: 2, courierName: "Cheap", rate: 80, estimatedDays: 4, etd: null, codAvailable: false },
    { courierId: 3, courierName: "Mid", rate: 120, estimatedDays: 2, etd: null, codAvailable: false },
  ];
  assert.equal(courierSelect.selectCourier(couriers, "recommended").courierId, 1);
  assert.equal(courierSelect.selectCourier(couriers, "cheapest").courierId, 2);
  assert.equal(courierSelect.selectCourier(couriers, "fastest").courierId, 1);
  assert.equal(courierSelect.selectCourier([], "cheapest"), null);
});

test("mock service marks the demo pincode unserviceable and advances tracking", async () => {
  const service = new mockService.MockShippingService();

  const bad = await service.checkServiceability({
    deliveryPincode: mockService.MOCK_UNSERVICEABLE_PINCODE,
    weightGrams: 500,
  });
  assert.equal(bad.available, false);
  assert.equal(bad.couriers.length, 0);

  const good = await service.checkServiceability({
    deliveryPincode: "560001",
    weightGrams: 500,
  });
  assert.equal(good.available, true);
  assert.ok(good.couriers.length > 0);

  mockService.resetMockTracking();
  const first = await service.track("MOCK-AWB-1");
  const second = await service.track("MOCK-AWB-1");
  assert.notEqual(first.status, second.status); // progresses per poll
  assert.ok(second.activities.length >= first.activities.length);

  const label = await service.getLabel("mock-shipment-1");
  assert.match(label.url, /\/api\/shipping\/mock-document\?type=label/);
});

test("parcel profile sums weight and keeps a sane box", () => {
  const profile = orderProfile.packageProfile([
    { units: 2, weightGrams: 300, lengthCm: 10, widthCm: 8, heightCm: 5 },
    { units: 1, weightGrams: 500, lengthCm: 20, widthCm: 12, heightCm: 9 },
  ]);
  assert.equal(profile.weightGrams, 1100);
  assert.equal(profile.lengthCm, 20);
  assert.equal(profile.widthCm, 12);
  assert.equal(profile.heightCm, 9);

  const empty = orderProfile.packageProfile([]);
  assert.deepEqual(empty, { weightGrams: 300, lengthCm: 15, widthCm: 12, heightCm: 8 });
});

test("tracking URL points at the carrier's public page", () => {
  assert.equal(
    shippingTypes.buildTrackingUrl("1234567890"),
    "https://shiprocket.co/tracking/1234567890"
  );
});

test("mock PDF is structurally valid and escapes literals", () => {
  const pdf = mockPdf.buildMockPdf(["MOCK SHIPPING LABEL", "AWB: 123"]);
  assert.ok(pdf.startsWith("%PDF-1.4"));
  assert.ok(pdf.endsWith("%%EOF"));
  assert.ok(pdf.includes("MOCK SHIPPING LABEL"));
  assert.ok(pdf.includes("xref"));
  assert.ok(pdf.includes("startxref"));
  assert.equal(mockPdf.escapePdfText("a(b)c\\d"), "a\\(b\\)c\\\\d");
});

/* ------------------------------------- server-only + route/SQL contracts */

test("credentials stay server-side: config is server-only, never NEXT_PUBLIC", () => {
  const config = readProjectFile("src/lib/shipping/config.ts");
  assert.match(config, /import "server-only"/);
  // Env access goes through one helper with a dynamic key — no inline reads
  // that could accidentally be inlined into a public bundle.
  assert.match(config, /process\.env\[name\]/);
  // Every SHIPROCKET_* / SERVICE_ROLE env var must be server-side.
  const secretVars = [...config.matchAll(/read\("([A-Z_]+)"\)/g)]
    .map((match) => match[1])
    .filter((name) => /SHIPROCKET|SERVICE_ROLE/.test(name));
  assert.ok(secretVars.length >= 3, "expected Shiprocket env reads");
  for (const name of secretVars) {
    assert.ok(!name.startsWith("NEXT_PUBLIC_"), `${name} must not be public`);
  }

  for (const file of [
    "src/lib/shipping/service.ts",
    "src/lib/shipping/shipmentStore.ts",
    "src/lib/shipping/runtime.ts",
  ]) {
    assert.match(readProjectFile(file), /import "server-only"/, file);
  }

  // The mode is all the client ever learns about.
  const actions = readProjectFile("src/lib/actions/shippingActions.ts");
  assert.match(actions, /getShippingSetupAction/);
  assert.doesNotMatch(actions, /SHIPROCKET_PASSWORD/);
});

test("webhook route: constant-time verify, fast 200, provider-free path", () => {
  const routePath = "src/app/api/hooks/tracking/route.ts";
  assert.ok(existsSync(path.join(ROOT, routePath)), "webhook route exists");

  const route = readProjectFile(routePath);
  assert.match(route, /verifyWebhookToken/);
  assert.match(route, /extractWebhookToken/);
  assert.match(route, /401/); // forged token rejected
  assert.match(route, /503/); // missing configuration reported, not crashed
  assert.match(route, /received/); // unknown events are acknowledged

  // The constant-time comparison itself lives in the pure module.
  assert.match(
    readProjectFile("src/lib/shipping/webhook.ts"),
    /timingSafeEqual/
  );

  // Shiprocket rejects webhook URLs containing shiprocket/kartrocket/sr/kr.
  const urlPath = "/api/hooks/tracking";
  for (const banned of ["shiprocket", "kartrocket", "sr", "kr"]) {
    assert.ok(
      !urlPath.includes(banned),
      `webhook URL path must not contain "${banned}"`
    );
  }
  assert.ok(
    !existsSync(path.join(ROOT, "src/app/api/webhooks/shiprocket")),
    "no shiprocket-named route may exist"
  );
});

test("polling fallback is secret-protected and rate-limited", () => {
  const route = readProjectFile("src/app/api/shipping/sync/route.ts");
  assert.match(route, /getCronSecret/);
  assert.match(route, /x-cron-secret/);
  assert.match(route, /Bearer /);
  assert.match(route, /401/);
  assert.match(route, /BATCH_LIMIT/);
  assert.match(route, /STALE_MINUTES/);
});

test("shipping actions re-verify roles from the database", () => {
  const actions = readProjectFile("src/lib/actions/shippingActions.ts");
  assert.match(actions, /requireShippingAccess/);
  assert.match(actions, /canManageShipments/);
  assert.match(actions, /is_seller_of_order/); // seller scope from the DB
  assert.match(actions, /admin_orders/); // role-scoped reads
  assert.match(actions, /seller_orders/);
  assert.match(actions, /customer/); // customers are rejected explicitly
  assert.match(actions, /FORBIDDEN/);
  // The status transition reuses the manual shipping path.
  assert.match(actions, /adminRepository\.shipOrder/);
  assert.match(actions, /updateOrderStatus/);
});

test("the UI enters shipping through one repository, mode-aware", () => {
  const repo = readProjectFile("src/lib/repositories/shippingRepository.ts");
  assert.match(repo, /isSupabaseMode/);
  assert.match(repo, /shippingActions/); // supabase branch → server actions
  assert.match(repo, /MockShippingService/); // mock branch → in-browser demo
  assert.match(repo, /ShippingError/);

  // The stub is gone from the order detail page; the panel replaced it.
  const orderPage = readProjectFile("src/app/admin/orders/[orderId]/page.tsx");
  assert.match(orderPage, /ShippingPanel/);
  assert.doesNotMatch(orderPage, /Shiprocket shipment \(Phase 8\)/);
});

test("migration 007: replay guard, no client writes, service-role sync", () => {
  const sql = readProjectFile("supabase/migrations/20261212000007_shipping.sql");

  // Idempotency lives in the database.
  assert.match(sql, /unique \(provider, event_key\)/);
  assert.match(sql, /create table if not exists public\.shipping_events/);

  // Clients can read but never write shipments/events.
  assert.match(sql, /revoke all on public\.shipments from anon, authenticated/);
  assert.match(sql, /revoke all on public\.shipping_events from anon, authenticated/);
  assert.match(sql, /for select/);
  assert.ok(
    !/for (insert|update|delete)\s*\n?\s*on public\.shipments\s*\n?\s*to authenticated/.test(
      sql
    ),
    "no client write policy on shipments"
  );

  // Webhook/polling drive order status through the one SQL function.
  assert.match(sql, /create or replace function public\.update_order_status/);
  assert.match(
    sql,
    /grant execute on function public\.update_order_status[\s\S]*?to [^;]*service_role/
  );
  assert.match(sql, /is_seller_of_order/); // reused from migration 004

  // Product shipping profile + pickup defaults.
  assert.match(sql, /weight_grams integer not null default 300/);
  assert.match(sql, /length_cm integer not null default 15/);
  assert.match(sql, /width_cm integer not null default 12/);
  assert.match(sql, /height_cm integer not null default 8/);
  assert.match(sql, /add column if not exists pickup_location_name text/);
  assert.match(sql, /pickup_pincode/);

  // Earnings ledger gains the informational shipping column.
  assert.match(sql, /'shippingCost'/);
  assert.match(sql, /courier_charge/);
});

test("README documents shipping setup and a webhook curl test", () => {
  const readme = readProjectFile("README.md");
  assert.match(readme, /Shipping setup/i);
  assert.match(readme, /api\/hooks\/tracking/);
  assert.match(readme, /x-api-key/);
  assert.match(readme, /SHIPROCKET_WEBHOOK_TOKEN/);
  assert.match(readme, /CRON_SECRET/);
});
