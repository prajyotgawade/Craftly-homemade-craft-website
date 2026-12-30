import test from "node:test";
import assert from "node:assert/strict";

import {
  calculateCommissionSplit,
  calculateOrderTotals,
} from "../orderMath.ts";
import {
  capCartQuantities,
  maxCartQuantities,
  mergeCartLines,
  unionWishlistIds,
} from "../cartMerge.ts";

/* ------------------------------------------------------------------ parity */

/**
 * Reference implementation of the SQL order engine's commission formula:
 *
 *   commission = round(item_total * commission_rate)   [Postgres numeric]
 *
 * `commission_rate` is numeric(5,4) (4 decimal places) and Postgres rounds
 * half away from zero on exact decimal arithmetic. Computed with BigInt so
 * no floating point noise can hide a disagreement with calculateCommissionSplit.
 */
function sqlCommission(total, rate) {
  const rateUnits = BigInt(Math.round(Math.max(0, rate) * 10000));
  const numerator = BigInt(Math.max(0, Math.round(total))) * rateUnits;
  // floor((2 * numerator + 10000) / 20000) === round half away from zero.
  return Number((2n * numerator + 10000n) / 20000n);
}

const PARITY_RATES = [0.05, 0.1, 0.12, 0.13, 0.15, 0.18, 0.2, 0.25, 0.5];

test("commission matches Postgres round(numeric) on hard-coded values", () => {
  // The same inputs are asserted against the SQL function in
  // supabase/tests/order_engine_checks.sql — keep both lists in sync.
  const cases = [
    { total: 499, rate: 0.1, commission: 50 },
    { total: 999, rate: 0.1, commission: 100 },
    { total: 1499, rate: 0.1, commission: 150 },
    { total: 1000, rate: 0.1, commission: 100 },
    { total: 1, rate: 0.1, commission: 0 },
    { total: 100, rate: 0.05, commission: 5 },
    { total: 1510, rate: 0.15, commission: 227 }, // exact 226.5 rounds up
    { total: 1525, rate: 0.18, commission: 275 }, // exact 274.5 rounds up
    { total: 12345, rate: 0.13, commission: 1605 },
    { total: 5000, rate: 0.0003, commission: 2 },
    { total: 9999, rate: 0.5, commission: 5000 },
  ];

  for (const { total, rate, commission } of cases) {
    const split = calculateCommissionSplit(total, rate);
    assert.equal(
      split.commissionAmount,
      commission,
      `TS commission for ${total} @ ${rate}`
    );
    assert.equal(
      split.sellerEarning,
      total - commission,
      `TS seller earning for ${total} @ ${rate}`
    );
    assert.equal(
      sqlCommission(total, rate),
      commission,
      `SQL commission for ${total} @ ${rate}`
    );
  }
});

test("TS and SQL commission formulas agree for every amount and rate", () => {
  for (const rate of PARITY_RATES) {
    for (let total = 1; total <= 2000; total += 1) {
      const ts = calculateCommissionSplit(total, rate);
      const sql = sqlCommission(total, rate);
      assert.equal(
        ts.commissionAmount,
        sql,
        `mismatch at ${total} @ ${rate}: TS ${ts.commissionAmount} vs SQL ${sql}`
      );
      assert.equal(ts.sellerEarning, total - sql);
    }
  }
});

test("order-level totals keep fees out of commission and seller earnings", () => {
  const totals = calculateOrderTotals(
    [
      { productId: "p1", sellerId: "s1", unitPrice: 499, mrp: 699, quantity: 3 },
      { productId: "p2", sellerId: "s2", unitPrice: 1510, mrp: 1510, quantity: 1 },
    ],
    {
      freeDeliveryThreshold: 999,
      flatDeliveryFee: 60,
      platformFee: 25,
      commissionRate: 0.15,
    }
  );

  // Items: 499*3 = 1497, 1510*1 = 1510 → itemsTotal 3007
  assert.equal(totals.itemsTotal, 3007);
  assert.equal(totals.deliveryFee, 0); // above the ₹999 threshold
  assert.equal(totals.platformFee, 25);
  assert.equal(totals.totalPayable, 3032);

  // Per item: 1497 @ 15% = 224.55 → 225 ; 1510 @ 15% = 226.5 → 227
  assert.equal(totals.itemBreakdowns[0].platformCommission, sqlCommission(1497, 0.15));
  assert.equal(totals.itemBreakdowns[1].platformCommission, sqlCommission(1510, 0.15));
  assert.equal(totals.itemBreakdowns[0].sellerEarning, 1497 - 225);

  // Order-level split is commission on items only — never on fees.
  // 3007 @ 15% = 451.05 → 451, so earnings = 3007 - 451 = 2556.
  assert.equal(totals.commissionAmount, 451);
  assert.equal(totals.commissionAmount, sqlCommission(3007, 0.15));
  assert.equal(totals.sellerEarning, 2556);
  assert.equal(
    totals.totalPayable - totals.deliveryFee - totals.platformFee,
    totals.itemsTotal
  );
});

/* ------------------------------------------------------------ cart merging */

test("cart merge keeps the higher quantity of guest and database lines", () => {
  const merged = mergeCartLines(
    [
      { productId: "p1", quantity: 2 },
      { productId: "p2", quantity: 6 },
    ],
    [
      { productId: "p1", quantity: 5 },
      { productId: "p3", quantity: 1 },
    ],
    () => 10
  );

  const byId = new Map(merged.map((line) => [line.productId, line.quantity]));
  assert.equal(byId.get("p1"), 5); // guest wins when higher
  assert.equal(byId.get("p2"), 6); // database wins when higher
  assert.equal(byId.get("p3"), 1); // guest-only line kept
  assert.equal(merged.length, 3);
});

test("cart merge caps merged quantities at stock and at the 10-unit limit", () => {
  const stock = { p1: 3, p2: 50, p3: 0, p4: 7 };
  const merged = mergeCartLines(
    [{ productId: "p1", quantity: 9 }],
    [
      { productId: "p2", quantity: 15 }, // over the 10-unit cap
      { productId: "p3", quantity: 4 }, // out of stock → collapses to 1
      { productId: "p4", quantity: 8 }, // over stock → capped to 7
    ],
    (id) => stock[id]
  );

  const byId = new Map(merged.map((line) => [line.productId, line.quantity]));
  assert.equal(byId.get("p1"), 3); // stock cap wins over quantity 9
  assert.equal(byId.get("p2"), 10); // hard 10-unit cap
  assert.equal(byId.get("p3"), 1); // kept at 1 so it re-validates on next load
  assert.equal(byId.get("p4"), 7); // stock cap
});

test("cart merge tolerates empty, duplicate and malformed lines", () => {
  assert.deepEqual(mergeCartLines([], [], () => 5), []);

  const merged = mergeCartLines(
    [{ productId: "p1", quantity: 0 }, { productId: "p1", quantity: -4 }],
    [{ productId: "p1", quantity: 2 }, { productId: "", quantity: 3 }],
    () => 10
  );
  assert.deepEqual(merged, [{ productId: "p1", quantity: 2 }]);

  const quantities = maxCartQuantities(
    [{ productId: "p1", quantity: "7" }],
    []
  );
  assert.equal(quantities.get("p1"), 7);
});

test("cart merge helper caps a bare quantity map", () => {
  const capped = capCartQuantities(
    new Map([
      ["p1", 12],
      ["p2", 2],
    ]),
    () => 4
  );
  assert.deepEqual(capped, [
    { productId: "p1", quantity: 4 },
    { productId: "p2", quantity: 2 },
  ]);
});

test("wishlist merge is a stable union of database and guest lists", () => {
  assert.deepEqual(unionWishlistIds(["a", "b"], ["b", "c"]), ["a", "b", "c"]);
  assert.deepEqual(unionWishlistIds([], ["c", "c", ""]), ["c"]);
  assert.deepEqual(unionWishlistIds(["x"], []), ["x"]);
  assert.deepEqual(unionWishlistIds(undefined, ["x"]), ["x"]);
});
