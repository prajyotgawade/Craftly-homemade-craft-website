/**
 * Signature verification for Razorpay and Cashfree.
 *
 * Pure functions over strings/buffers so they can be unit tested without a
 * server. Every comparison is constant time. Nothing here reads secrets from
 * the environment — the caller (server only) supplies them.
 *
 * Razorpay  : HMAC-SHA256 hex over the raw webhook body, and over
 *             `order_id + "|" + payment_id` for checkout verification.
 * Cashfree  : Base64(HMAC-SHA256(timestamp + rawBody, clientSecret)).
 */

import { createHash, createHmac, timingSafeEqual } from "node:crypto";

function constantTimeEquals(a: string, b: string): boolean {
  if (typeof a !== "string" || typeof b !== "string") return false;
  const left = Buffer.from(a, "utf8");
  const right = Buffer.from(b, "utf8");
  if (left.length !== right.length || left.length === 0) return false;
  return timingSafeEqual(left, right);
}

export function sha256Hex(input: string): string {
  return createHash("sha256").update(input, "utf8").digest("hex");
}

/** `hmac_sha256(order_id + "|" + payment_id, key_secret)` as lowercase hex. */
export function razorpayCheckoutSignature(
  orderId: string,
  paymentId: string,
  keySecret: string
): string {
  return createHmac("sha256", keySecret)
    .update(`${orderId}|${paymentId}`, "utf8")
    .digest("hex");
}

/** Verifies the signature checkout.js hands back after a successful payment. */
export function verifyRazorpayCheckoutSignature(
  input: { orderId: string; paymentId: string },
  signature: string,
  keySecret: string
): boolean {
  if (!input.orderId || !input.paymentId || !signature || !keySecret) {
    return false;
  }
  const expected = razorpayCheckoutSignature(
    input.orderId,
    input.paymentId,
    keySecret
  );
  return constantTimeEquals(expected, signature.trim());
}

/** `X-Razorpay-Signature` = HMAC-SHA256(rawBody, webhookSecret) hex. */
export function verifyRazorpayWebhookSignature(
  rawBody: string,
  signature: string | null | undefined,
  webhookSecret: string
): boolean {
  if (!rawBody || !signature || !webhookSecret) return false;
  const expected = createHmac("sha256", webhookSecret)
    .update(rawBody, "utf8")
    .digest("hex");
  return constantTimeEquals(expected, signature.trim());
}

/** Base64(HMAC-SHA256(x-webhook-timestamp + rawBody, clientSecret)). */
export function cashfreeWebhookSignature(
  rawBody: string,
  timestamp: string,
  clientSecret: string
): string {
  return createHmac("sha256", clientSecret)
    .update(`${timestamp}${rawBody}`, "utf8")
    .digest("base64");
}

export function verifyCashfreeWebhookSignature(
  rawBody: string,
  signature: string | null | undefined,
  timestamp: string | null | undefined,
  clientSecret: string
): boolean {
  if (!rawBody || !signature || !timestamp || !clientSecret) return false;
  const expected = cashfreeWebhookSignature(rawBody, timestamp, clientSecret);
  return constantTimeEquals(expected, signature.trim());
}
