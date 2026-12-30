import test from "node:test";
import assert from "node:assert/strict";
import {
  calculateCartSummary,
  calculateItemTotal,
  calculateDiscountAmount,
} from "../cartMath.ts";

const mockProductA = {
  id: "prod_a",
  slug: "artisan-candle",
  title: "Saffron Soy Candle",
  price: 499,
  mrp: 799,
  stock: 10,
};

const mockProductB = {
  id: "prod_b",
  slug: "terracotta-jhumkas",
  title: "Terracotta Jhumkas",
  price: 649,
  mrp: 999,
  stock: 5,
};

test("calculateItemTotal multiplies price and quantity accurately", () => {
  assert.equal(calculateItemTotal(499, 2), 998);
  assert.equal(calculateItemTotal(0, 5), 0);
  assert.equal(calculateItemTotal(-100, 2), 0);
});

test("calculateDiscountAmount calculates total MRP savings", () => {
  // MRP: 799, Price: 499 -> Saving: 300 per unit
  assert.equal(calculateDiscountAmount(499, 799, 1), 300);
  assert.equal(calculateDiscountAmount(499, 799, 3), 900);
  // When MRP is lower than or equal to price
  assert.equal(calculateDiscountAmount(500, 500, 1), 0);
});

test("calculateCartSummary handles empty cart gracefully", () => {
  const summary = calculateCartSummary([]);
  assert.equal(summary.itemCount, 0);
  assert.equal(summary.subtotal, 0);
  assert.equal(summary.totalMrp, 0);
  assert.equal(summary.totalSavings, 0);
  assert.equal(summary.deliveryFee, 0);
  assert.equal(summary.totalPayable, 0);
  assert.equal(summary.isFreeDelivery, true);
});

test("calculateCartSummary charges standard delivery fee when below ₹999 threshold", () => {
  const items = [
    {
      id: "cart_1",
      productId: mockProductA.id,
      product: mockProductA,
      quantity: 1,
      unitPrice: 499,
      totalPrice: 499,
    },
  ];

  const summary = calculateCartSummary(items, {
    freeDeliveryThreshold: 999,
    standardDeliveryFee: 79,
  });

  assert.equal(summary.itemCount, 1);
  assert.equal(summary.subtotal, 499);
  assert.equal(summary.totalMrp, 799);
  assert.equal(summary.totalSavings, 300);
  assert.equal(summary.deliveryFee, 79);
  assert.equal(summary.isFreeDelivery, false);
  assert.equal(summary.amountNeededForFreeDelivery, 500); // 999 - 499
  assert.equal(summary.totalPayable, 578); // 499 + 79
});

test("calculateCartSummary grants free delivery when at or above ₹999 threshold", () => {
  const items = [
    {
      id: "cart_1",
      productId: mockProductA.id,
      product: mockProductA,
      quantity: 1,
      unitPrice: 499,
      totalPrice: 499,
    },
    {
      id: "cart_2",
      productId: mockProductB.id,
      product: mockProductB,
      quantity: 1,
      unitPrice: 649,
      totalPrice: 649,
    },
  ];

  // Subtotal = 499 + 649 = 1148 (>= 999)
  const summary = calculateCartSummary(items, {
    freeDeliveryThreshold: 999,
    standardDeliveryFee: 79,
  });

  assert.equal(summary.itemCount, 2);
  assert.equal(summary.subtotal, 1148);
  assert.equal(summary.totalMrp, 1798); // 799 + 999
  assert.equal(summary.totalSavings, 650); // 1798 - 1148
  assert.equal(summary.deliveryFee, 0);
  assert.equal(summary.isFreeDelivery, true);
  assert.equal(summary.amountNeededForFreeDelivery, 0);
  assert.equal(summary.totalPayable, 1148);
});

