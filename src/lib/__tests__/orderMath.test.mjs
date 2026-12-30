import test from "node:test";
import assert from "node:assert/strict";
import {
  calculateCommissionSplit,
  calculateOrderTotals,
  validateUtr,
  shouldClearCartForOrderStatus,
  findExistingIdempotentOrder,
} from "../orderMath.ts";

const defaultRules = {
  freeDeliveryThreshold: 999,
  flatDeliveryFee: 60,
  platformFee: 0,
  commissionRate: 0.1,
};

test("calculateCommissionSplit computes rounded commission and seller earning", () => {
  // Exact 10%
  assert.deepEqual(calculateCommissionSplit(1000, 0.1), {
    commissionAmount: 100,
    sellerEarning: 900,
  });

  // Rounding case: 499 * 0.1 = 49.9 -> 50 commission, 449 seller earning
  assert.deepEqual(calculateCommissionSplit(499, 0.1), {
    commissionAmount: 50,
    sellerEarning: 449,
  });

  // 1499 * 0.1 = 149.9 -> 150 commission, 1349 seller earning
  assert.deepEqual(calculateCommissionSplit(1499, 0.1), {
    commissionAmount: 150,
    sellerEarning: 1349,
  });
});

test("calculateOrderTotals handles free-delivery threshold edge cases (just below, exact, just above)", () => {
  // 1. Just below threshold (₹998 < ₹999) => ₹60 delivery fee
  const justBelow = calculateOrderTotals(
    [{ productId: "p1", sellerId: "s1", unitPrice: 998, mrp: 1200, quantity: 1 }],
    defaultRules
  );
  assert.equal(justBelow.itemsTotal, 998);
  assert.equal(justBelow.discount, 202);
  assert.equal(justBelow.deliveryFee, 60);
  assert.equal(justBelow.isFreeDelivery, false);
  assert.equal(justBelow.totalPayable, 1058);
  // Delivery fee is NOT part of seller earning or commission
  assert.equal(justBelow.commissionAmount, 100);
  assert.equal(justBelow.sellerEarning, 898);

  // 2. Exactly at threshold (₹999 === ₹999) => Free delivery
  const exact = calculateOrderTotals(
    [{ productId: "p1", sellerId: "s1", unitPrice: 999, mrp: 999, quantity: 1 }],
    defaultRules
  );
  assert.equal(exact.itemsTotal, 999);
  assert.equal(exact.deliveryFee, 0);
  assert.equal(exact.isFreeDelivery, true);
  assert.equal(exact.totalPayable, 999);
  assert.equal(exact.commissionAmount, 100);
  assert.equal(exact.sellerEarning, 899);

  // 3. Just above threshold (₹1000 > ₹999) => Free delivery
  const justAbove = calculateOrderTotals(
    [{ productId: "p1", sellerId: "s1", unitPrice: 500, mrp: 650, quantity: 2 }],
    defaultRules
  );
  assert.equal(justAbove.itemsTotal, 1000);
  assert.equal(justAbove.discount, 300);
  assert.equal(justAbove.deliveryFee, 0);
  assert.equal(justAbove.isFreeDelivery, true);
  assert.equal(justAbove.totalPayable, 1000);
  assert.equal(justAbove.commissionAmount, 100);
  assert.equal(justAbove.sellerEarning, 900);
});

test("calculateOrderTotals excludes delivery and platform fees from seller earnings", () => {
  const res = calculateOrderTotals(
    [{ productId: "p1", sellerId: "s1", unitPrice: 800, mrp: 1000, quantity: 1 }],
    { ...defaultRules, platformFee: 25 }
  );

  assert.equal(res.itemsTotal, 800);
  assert.equal(res.deliveryFee, 60);
  assert.equal(res.platformFee, 25);
  assert.equal(res.totalPayable, 885); // 800 + 60 + 25
  assert.equal(res.commissionAmount, 80); // 10% of 800 only
  assert.equal(res.sellerEarning, 720); // 800 - 80 only
});

test("validateUtr validates 12-digit UPI reference numbers and rejects invalid ones", () => {
  assert.deepEqual(validateUtr("432189012345"), {
    isValid: true,
    cleanUtr: "432189012345",
  });
  assert.deepEqual(validateUtr(" 4321 8901 2345 "), {
    isValid: true,
    cleanUtr: "432189012345",
  });

  assert.equal(validateUtr("").isValid, false);
  assert.equal(validateUtr("12345678901").isValid, false); // 11 digits
  assert.equal(validateUtr("1234567890123").isValid, false); // 13 digits
  assert.equal(validateUtr("43218901234A").isValid, false); // non-numeric
});

test("findExistingIdempotentOrder prevents duplicate orders on double submit", () => {
  const existingOrders = [
    { id: "ord_1", userId: "usr_1", idempotencyKey: "chk_key_abc" },
    { id: "ord_2", userId: "usr_2", idempotencyKey: "chk_key_abc" },
  ];

  // Same user + same idempotencyKey returns existing order
  const found = findExistingIdempotentOrder(existingOrders, "usr_1", "chk_key_abc");
  assert.ok(found);
  assert.equal(found.id, "ord_1");

  // New idempotencyKey allows creating a new order
  const missing = findExistingIdempotentOrder(existingOrders, "usr_1", "chk_key_new");
  assert.equal(missing, null);
});

test("shouldClearCartForOrderStatus clears cart only on confirmed or payment_verification", () => {
  assert.equal(shouldClearCartForOrderStatus("confirmed"), true);
  assert.equal(shouldClearCartForOrderStatus("payment_verification"), true);

  assert.equal(shouldClearCartForOrderStatus("pending_payment"), false);
  assert.equal(shouldClearCartForOrderStatus("cancelled"), false);
  assert.equal(shouldClearCartForOrderStatus("packed"), false);
  assert.equal(shouldClearCartForOrderStatus("shipped"), false);
  assert.equal(shouldClearCartForOrderStatus("delivered"), false);
});
