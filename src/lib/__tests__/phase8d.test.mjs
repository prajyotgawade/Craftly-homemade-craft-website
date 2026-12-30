import test from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

/**
 * Phase 8D — gateway payments.
 *
 * Covers the rules the security review cares about:
 *   * signature verification for both providers (valid / invalid / tampered),
 *   * webhook idempotency (deterministic event ids + no status downgrade),
 *   * amount tampering is ignored,
 *   * rupee -> paise conversion,
 *   * and the SQL/route contracts that cannot be unit tested without a
 *     database (ownership, refund permissions, raw-body verification).
 *
 * Only pure modules are imported: anything marked `server-only` throws when
 * loaded outside a React Server bundle, so those guarantees are asserted
 * against the shipped source instead.
 */

const signatures = await import("../payments/signatures.ts");
const money = await import("../payments/money.ts");
const normalize = await import("../payments/normalize.ts");
const evaluate = await import("../payments/evaluate.ts");

const ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../../.."
);

function readProjectFile(relativePath) {
  return readFileSync(path.join(ROOT, relativePath), "utf8");
}

/* ------------------------------------------------------------- money */

test("rupees -> paise is exact and rejects invalid amounts", () => {
  assert.equal(money.rupeesToPaise(1299), 129900);
  assert.equal(money.rupeesToPaise(1), 100);
  // Binary floating point drift must not leak into a charge.
  assert.equal(money.rupeesToPaise(19.99), 1999);
  assert.equal(money.rupeesToPaise(0.5), 50);

  assert.throws(() => money.rupeesToPaise(0), /INVALID_AMOUNT/);
  assert.throws(() => money.rupeesToPaise(-10), /INVALID_AMOUNT/);
  assert.throws(() => money.rupeesToPaise(Number.NaN), /INVALID_AMOUNT/);
  assert.throws(() => money.rupeesToPaise(Number.POSITIVE_INFINITY), /INVALID_AMOUNT/);
});

test("gateway amount units convert back and forth", () => {
  assert.equal(money.paiseToRupees(129900), 1299);
  assert.equal(money.majorAmountToPaise(500), 50000);
  assert.equal(money.majorAmountToPaise(500.0), 50000);
  assert.equal(money.majorAmountToPaise(19.99), 1999);
  assert.throws(() => money.majorAmountToPaise(Number.NaN), /INVALID_AMOUNT/);
});

/* --------------------------------------------------- razorpay signatures */

const RZP_SECRET = "rzp_test_supersecret";
const RZP_ORDER = "order_NqR0k2i8y9WpLm";
const RZP_PAYMENT = "pay_NqR0l3Jq4Tz8vB";

test("Razorpay checkout signature: valid, invalid and tampered", () => {
  const signature = signatures.razorpayCheckoutSignature(
    RZP_ORDER,
    RZP_PAYMENT,
    RZP_SECRET
  );

  assert.equal(
    signatures.verifyRazorpayCheckoutSignature(
      { orderId: RZP_ORDER, paymentId: RZP_PAYMENT },
      signature,
      RZP_SECRET
    ),
    true
  );

  // Wrong secret.
  assert.equal(
    signatures.verifyRazorpayCheckoutSignature(
      { orderId: RZP_ORDER, paymentId: RZP_PAYMENT },
      signature,
      "rzp_test_othersecret"
    ),
    false
  );

  // Tampered payment id (attacker swaps in their own payment).
  assert.equal(
    signatures.verifyRazorpayCheckoutSignature(
      { orderId: RZP_ORDER, paymentId: "pay_someone_else" },
      signature,
      RZP_SECRET
    ),
    false
  );

  // Tampered order id.
  assert.equal(
    signatures.verifyRazorpayCheckoutSignature(
      { orderId: "order_other", paymentId: RZP_PAYMENT },
      signature,
      RZP_SECRET
    ),
    false
  );

  // Tampered signature string.
  assert.equal(
    signatures.verifyRazorpayCheckoutSignature(
      { orderId: RZP_ORDER, paymentId: RZP_PAYMENT },
      `${signature.slice(0, -1)}${signature.endsWith("0") ? "1" : "0"}`,
      RZP_SECRET
    ),
    false
  );

  // Garbage inputs never validate.
  assert.equal(
    signatures.verifyRazorpayCheckoutSignature(
      { orderId: RZP_ORDER, paymentId: RZP_PAYMENT },
      "",
      RZP_SECRET
    ),
    false
  );
  assert.equal(
    signatures.verifyRazorpayCheckoutSignature(
      { orderId: "", paymentId: "" },
      signature,
      RZP_SECRET
    ),
    false
  );
});

test("Razorpay webhook signature: valid, invalid and tampered", () => {
  const body = JSON.stringify({
    event: "order.paid",
    payload: { order: { entity: { id: RZP_ORDER } } },
  });
  const secret = "whsec_razorpay";
  const signature = createHmac("sha256", secret).update(body).digest("hex");

  assert.equal(
    signatures.verifyRazorpayWebhookSignature(body, signature, secret),
    true
  );

  // Tampered body (amount changed after signing).
  const tamperedBody = body.replace("order.paid", "order.paid ");
  assert.equal(
    signatures.verifyRazorpayWebhookSignature(tamperedBody, signature, secret),
    false
  );

  // Wrong webhook secret.
  assert.equal(
    signatures.verifyRazorpayWebhookSignature(body, signature, "whsec_other"),
    false
  );

  // Tampered signature.
  assert.equal(
    signatures.verifyRazorpayWebhookSignature(
      body,
      `dead${signature.slice(4)}`,
      secret
    ),
    false
  );

  // Missing pieces never validate.
  assert.equal(signatures.verifyRazorpayWebhookSignature(body, null, secret), false);
  assert.equal(signatures.verifyRazorpayWebhookSignature(body, signature, ""), false);
  assert.equal(signatures.verifyRazorpayWebhookSignature("", signature, secret), false);
});

/* -------------------------------------------------- cashfree signatures */

test("Cashfree webhook signature: valid, invalid and tampered", () => {
  const body = JSON.stringify({
    type: "PAYMENT_SUCCESS_WEBHOOK",
    data: { order: { order_id: "CF123" } },
  });
  const secret = "cashfree_client_secret";
  const timestamp = "1765398400000";
  const signature = signatures.cashfreeWebhookSignature(body, timestamp, secret);

  assert.equal(
    signatures.verifyCashfreeWebhookSignature(body, signature, timestamp, secret),
    true
  );

  // Tampered body.
  assert.equal(
    signatures.verifyCashfreeWebhookSignature(
      `${body} `,
      signature,
      timestamp,
      secret
    ),
    false
  );

  // Tampered timestamp (replay of an old signature).
  assert.equal(
    signatures.verifyCashfreeWebhookSignature(
      body,
      signature,
      "1765398000000",
      secret
    ),
    false
  );

  // Wrong secret.
  assert.equal(
    signatures.verifyCashfreeWebhookSignature(body, signature, timestamp, "other"),
    false
  );

  // Tampered signature.
  assert.equal(
    signatures.verifyCashfreeWebhookSignature(
      body,
      `${signature.slice(0, -1)}${signature.endsWith("A") ? "B" : "A"}`,
      timestamp,
      secret
    ),
    false
  );

  // Missing pieces never validate.
  assert.equal(
    signatures.verifyCashfreeWebhookSignature(body, null, timestamp, secret),
    false
  );
  assert.equal(
    signatures.verifyCashfreeWebhookSignature(body, signature, null, secret),
    false
  );
});

/* --------------------------------------------------------- normalising */

const RAZORPAY_PAID_BODY = JSON.stringify({
  event: "order.paid",
  payload: {
    payment: {
      entity: {
        id: RZP_PAYMENT,
        order_id: RZP_ORDER,
        amount: 129900,
        method: "upi",
        status: "captured",
      },
    },
  },
});

test("Razorpay order.paid normalises to a paid event with the event id", () => {
  const event = normalize.normalizeRazorpayEvent(
    JSON.parse(RAZORPAY_PAID_BODY),
    "evt_abc123",
    RAZORPAY_PAID_BODY
  );

  assert.ok(event);
  assert.equal(event.provider, "razorpay");
  assert.equal(event.eventId, "evt_abc123");
  assert.equal(event.eventType, "order.paid");
  assert.equal(event.providerOrderId, RZP_ORDER);
  assert.equal(event.providerPaymentId, RZP_PAYMENT);
  assert.equal(event.amountPaise, 129900);
  assert.equal(event.outcome, "paid");
  assert.equal(event.method, "upi");
});

test("Razorpay payment.failed keeps the failure reason, refund carries the refund id", () => {
  const failedBody = JSON.stringify({
    event: "payment.failed",
    payload: {
      payment: {
        entity: {
          id: RZP_PAYMENT,
          order_id: RZP_ORDER,
          amount: 129900,
          method: "card",
          status: "failed",
          error_description: "Your bank declined the payment",
        },
      },
    },
  });
  const failed = normalize.normalizeRazorpayEvent(
    JSON.parse(failedBody),
    "evt_failed",
    failedBody
  );
  assert.ok(failed);
  assert.equal(failed.outcome, "failed");
  assert.equal(failed.failureReason, "Your bank declined the payment");

  const refundBody = JSON.stringify({
    event: "refund.processed",
    payload: {
      refund: {
        entity: {
          id: "rfnd_1",
          payment_id: RZP_PAYMENT,
          amount: 129900,
          status: "processed",
        },
      },
      payment: { entity: { id: RZP_PAYMENT, order_id: RZP_ORDER } },
    },
  });
  const refunded = normalize.normalizeRazorpayEvent(
    JSON.parse(refundBody),
    "evt_refund",
    refundBody
  );
  assert.ok(refunded);
  assert.equal(refunded.outcome, "refunded");
  assert.equal(refunded.refundId, "rfnd_1");
  assert.equal(refunded.amountPaise, 129900);
});

test("Razorpay events we do not handle are ignored", () => {
  assert.equal(
    normalize.normalizeRazorpayEvent(
      { event: "payment.pending", payload: {} },
      "evt_x",
      "{}"
    ),
    null
  );
  assert.equal(normalize.normalizeRazorpayEvent(null, "evt_x", "{}"), null);
  assert.equal(
    normalize.normalizeRazorpayEvent({ event: "order.paid" }, "evt_x", "{}"),
    null
  );
});

test("Cashfree success / failure / refund normalise with rupee amounts", () => {
  const successBody = JSON.stringify({
    type: "PAYMENT_SUCCESS_WEBHOOK",
    data: {
      order: { order_id: "CFORD1", order_amount: 1299 },
      payment: {
        cf_payment_id: "CFPAY1",
        payment_status: "SUCCESS",
        payment_amount: 1299,
        payment_group: "upi",
      },
    },
  });
  const success = normalize.normalizeCashfreeEvent(
    JSON.parse(successBody),
    "idem_1",
    successBody
  );
  assert.ok(success);
  assert.equal(success.provider, "cashfree");
  assert.equal(success.eventId, "idem_1");
  assert.equal(success.providerOrderId, "CFORD1");
  assert.equal(success.providerPaymentId, "CFPAY1");
  assert.equal(success.amountPaise, 129900);
  assert.equal(success.outcome, "paid");

  const failedBody = JSON.stringify({
    type: "PAYMENT_FAILED_WEBHOOK",
    data: {
      order: { order_id: "CFORD1" },
      payment: {
        cf_payment_id: "CFPAY1",
        payment_status: "FAILED",
        payment_amount: 1299,
        payment_message: "Declined by bank",
      },
    },
  });
  const failed = normalize.normalizeCashfreeEvent(
    JSON.parse(failedBody),
    "idem_2",
    failedBody
  );
  assert.ok(failed);
  assert.equal(failed.outcome, "failed");
  assert.equal(failed.failureReason, "Declined by bank");

  const refundBody = JSON.stringify({
    type: "REFUND_STATUS_WEBHOOK",
    data: {
      order: { order_id: "CFORD1" },
      payment: { cf_payment_id: "CFPAY1" },
      refund: {
        cf_refund_id: "CFRF1",
        refund_status: "SUCCESS",
        refund_amount: 1299,
      },
    },
  });
  const refunded = normalize.normalizeCashfreeEvent(
    JSON.parse(refundBody),
    "idem_3",
    refundBody
  );
  assert.ok(refunded);
  assert.equal(refunded.outcome, "refunded");
  assert.equal(refunded.refundId, "CFRF1");
  assert.equal(refunded.amountPaise, 129900);

  // A cancelled or rejected refund must change nothing.
  const cancelledRefund = JSON.parse(refundBody);
  cancelledRefund.data.refund.refund_status = "CANCELLED";
  assert.equal(
    normalize.normalizeCashfreeEvent(cancelledRefund, "idem_4", refundBody),
    null
  );

  assert.equal(
    normalize.normalizeCashfreeEvent({ nope: true }, "idem_5", "{}"),
    null
  );
});

test("dropped Cashfree payments count as failures so a retry stays possible", () => {
  const body = JSON.stringify({
    type: "PAYMENT_USER_DROPPED_WEBHOOK",
    data: {
      order: { order_id: "CFORD1" },
      payment: { cf_payment_id: "CFPAY1", payment_status: "USER_DROPPED" },
    },
  });
  const event = normalize.normalizeCashfreeEvent(JSON.parse(body), "idem_6", body);
  assert.ok(event);
  assert.equal(event.outcome, "failed");
});

/* -------------------------------------------------- idempotency + rules */

function paidEvent(overrides = {}) {
  return {
    provider: "razorpay",
    eventId: "evt_1",
    eventType: "order.paid",
    providerOrderId: RZP_ORDER,
    providerPaymentId: RZP_PAYMENT,
    amountPaise: 129900,
    outcome: "paid",
    method: "upi",
    failureReason: null,
    refundId: null,
    ...overrides,
  };
}

test("webhook replays are no-ops: deterministic event ids and no downgrade", () => {
  // Without a provider event header the id is derived from the raw body, so
  // a redelivered webhook collides on the unique (provider, event_id) index.
  const first = normalize.normalizeRazorpayEvent(
    JSON.parse(RAZORPAY_PAID_BODY),
    null,
    RAZORPAY_PAID_BODY
  );
  const replay = normalize.normalizeRazorpayEvent(
    JSON.parse(RAZORPAY_PAID_BODY),
    null,
    RAZORPAY_PAID_BODY
  );
  assert.ok(first && replay);
  assert.equal(first.eventId, replay.eventId);
  assert.match(first.eventId, /^sha256:[0-9a-f]{64}$/);

  // Second layer: a repeated "paid" for an attempt that is already paid
  // never advances the status (mirrors the SQL ranking guard).
  const secondApply = evaluate.evaluateGatewayEvent({
    currentStatus: "paid",
    expectedAmountPaise: 129900,
    event: paidEvent(),
  });
  assert.equal(secondApply.apply, false);
  assert.equal(secondApply.reason, "status_not_advanced");

  // A late failure never downgrades a paid attempt.
  const lateFailure = evaluate.evaluateGatewayEvent({
    currentStatus: "paid",
    expectedAmountPaise: 129900,
    event: paidEvent({ outcome: "failed", eventId: "evt_2" }),
  });
  assert.equal(lateFailure.apply, false);
  assert.equal(lateFailure.reason, "status_not_advanced");

  // A refund only ever applies to money that was actually taken.
  const refundOnCreated = evaluate.evaluateGatewayEvent({
    currentStatus: "created",
    expectedAmountPaise: 129900,
    event: paidEvent({ outcome: "refunded", refundId: "rfnd_1" }),
  });
  assert.equal(refundOnCreated.apply, false);
  assert.equal(refundOnCreated.reason, "refund_requires_paid");

  const refundOnPaid = evaluate.evaluateGatewayEvent({
    currentStatus: "paid",
    expectedAmountPaise: 129900,
    event: paidEvent({ outcome: "refunded", refundId: "rfnd_1" }),
  });
  assert.equal(refundOnPaid.apply, true);
});

test("amount tampering is ignored, whatever the provider claims", () => {
  const tampered = evaluate.evaluateGatewayEvent({
    currentStatus: "pending",
    expectedAmountPaise: 129900,
    event: paidEvent({ amountPaise: 1 }),
  });
  assert.equal(tampered.apply, false);
  assert.equal(tampered.reason, "amount_mismatch");

  const overcharged = evaluate.evaluateGatewayEvent({
    currentStatus: "pending",
    expectedAmountPaise: 129900,
    event: paidEvent({ amountPaise: 129901 }),
  });
  assert.equal(overcharged.apply, false);
  assert.equal(overcharged.reason, "amount_mismatch");

  // An unknown amount is not treated as a mismatch, but SQL re-checks anyway.
  const unknown = evaluate.evaluateGatewayEvent({
    currentStatus: "pending",
    expectedAmountPaise: 129900,
    event: paidEvent({ amountPaise: null }),
  });
  assert.equal(unknown.apply, true);
});

test("normal progress is allowed: created -> pending -> paid", () => {
  const toPending = evaluate.evaluateGatewayEvent({
    currentStatus: "created",
    expectedAmountPaise: 129900,
    event: paidEvent({ outcome: "pending" }),
  });
  assert.equal(toPending.apply, true);

  const toPaid = evaluate.evaluateGatewayEvent({
    currentStatus: "pending",
    expectedAmountPaise: 129900,
    event: paidEvent(),
  });
  assert.equal(toPaid.apply, true);

  const toFailed = evaluate.evaluateGatewayEvent({
    currentStatus: "pending",
    expectedAmountPaise: 129900,
    event: paidEvent({ outcome: "failed", failureReason: "declined" }),
  });
  assert.equal(toFailed.apply, true);
});

test("a failed attempt can be retried (paid applies after failed)", () => {
  const retry = evaluate.evaluateGatewayEvent({
    currentStatus: "failed",
    expectedAmountPaise: 129900,
    event: paidEvent({ eventId: "evt_retry" }),
  });
  assert.equal(retry.apply, true);
  assert.equal(evaluate.affectsOrderStatus("paid"), true);
  assert.equal(evaluate.affectsOrderStatus("failed"), false);
});

/* -------------------------------------- SQL + route security contracts */

const migration = readProjectFile(
  "supabase/migrations/20261210000006_gateway_payments.sql"
);

test("migration 006: only one paid attempt per order, idempotent events", () => {
  assert.match(migration, /payments_single_paid_per_order/);
  assert.match(migration, /unique \(provider, event_id\)/);
  assert.match(migration, /on conflict \(provider, event_id\) do nothing/);
  // No client role can write payments or events directly.
  assert.match(
    migration,
    /revoke all on public\.payments from anon, authenticated/
  );
  assert.match(
    migration,
    /revoke all on public\.payment_events from anon, authenticated/
  );
});

test("migration 006: amounts come from the order row, never the caller", () => {
  // Rupees -> paise happens in SQL from orders.total_payable.
  assert.match(migration, /v_order\.total_payable \* 100/);
  // Gateway-reported amounts must match the stored attempt.
  assert.match(
    migration,
    /p_gateway_amount_paise <> v_payment\.amount/
  );
  // The caller cannot supply an amount at all.
  assert.ok(!/p_amount/.test(migration), "no amount parameter is accepted");
});

test("migration 006: cross-user access is rejected by the owner check", () => {
  assert.match(migration, /o\.user_id = auth\.uid\(\)/);
  // Both write paths verify the caller owns the order (or is admin/service).
  const ownerChecks = migration.match(/v_uid = v_order\.user_id/g) || [];
  assert.ok(ownerChecks.length >= 2, "owner check on attempt + status apply");
  assert.match(migration, /public\.is_admin\(\)/);
  assert.match(migration, /public\.is_service_role\(\)/);
});

test("migration 006: expiry never cancels a paid or in-flight payment", () => {
  assert.match(
    migration,
    /p_order_ids uuid\[\]/,
    "expiry is driven by an explicit id list from the cron route"
  );
  const expirySection = migration.slice(
    migration.indexOf("expire_pending_payment_orders")
  );
  assert.match(expirySection, /payment_status = 'paid'::public\.payment_status/);
  assert.match(expirySection, /'paid'::public\.gateway_payment_status,\s*'pending'::public\.gateway_payment_status/);
  assert.match(expirySection, /stock = p\.stock \+ oi\.quantity/, "stock is restored");
});

test("webhook routes verify the raw body before parsing and answer 401", () => {
  for (const provider of ["razorpay", "cashfree"]) {
    const source = readProjectFile(
      `src/app/api/webhooks/${provider}/route.ts`
    );
    const rawRead = source.indexOf("await request.text()");
    const parse = source.indexOf("JSON.parse(rawBody)");
    assert.ok(rawRead >= 0, `${provider} reads the raw body`);
    assert.ok(parse > rawRead, `${provider} verifies before parsing`);
    assert.match(source, /status: 401/, `${provider} rejects bad signatures`);
    assert.match(source, /status: 400/, `${provider} rejects malformed bodies`);
    assert.ok(
      !/RAZORPAY_KEY_SECRET|CASHFREE_CLIENT_SECRET/.test(
        source.replace(/config\.(keySecret|clientSecret)/g, "")
      ),
      `${provider} never inlines a secret`
    );
  }
});

test("the expiry cron requires the shared secret", () => {
  const source = readProjectFile("src/app/api/cron/expire-orders/route.ts");
  assert.match(source, /getCronSecret\(\)/);
  assert.match(source, /status: 401/);
  assert.match(source, /status: 503/);
  assert.match(source, /Bearer /);
});

test("refund via gateway is admin-only and idempotent", () => {
  const source = readProjectFile("src/lib/actions/paymentActions.ts");
  assert.match(source, /role !== "admin"/);
  assert.match(source, /Only admins can refund a payment/);
  // Deterministic refund identifiers so retries never refund twice.
  assert.match(source, /idempotencyKey: `refund_/);
  assert.match(source, /refundId: `RF\$\{attempt\.id/);
  // Status changes only through the SQL engine: no direct writes here.
  assert.match(source, /applyGatewayEvent\(/);
  assert.ok(
    !/\.update\(/.test(source),
    "server actions never update rows directly"
  );
  assert.ok(
    !/payment_status\s*=[^=]/.test(source),
    "server actions never assign payment status directly"
  );
});

test("checkout only offers gateways the server has keys for", () => {
  const availability = readProjectFile("src/lib/payments/config.ts");
  assert.match(availability, /import "server-only"/);
  assert.match(availability, /getPaymentAvailability/);

  // The availability answer is built from public values only.
  const availabilityBody = availability.slice(
    availability.indexOf("export function getPaymentAvailability"),
    availability.indexOf("/** Shared secret for the Vercel Cron")
  );
  assert.ok(
    !/keySecret|clientSecret/.test(availabilityBody),
    "availability never exposes a secret"
  );

  const actions = readProjectFile("src/lib/actions/paymentActions.ts");
  const availabilityAction = actions.slice(
    actions.indexOf("export async function getPaymentAvailabilityAction"),
    actions.indexOf("/* Create a gateway payment")
  );
  assert.match(availabilityAction, /getPaymentAvailability\(\)/);
  assert.ok(
    !/keySecret|clientSecret/.test(availabilityAction),
    "the availability response carries no secret"
  );
});
