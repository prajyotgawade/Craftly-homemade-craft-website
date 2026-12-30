import test, { beforeEach } from "node:test";
import assert from "node:assert/strict";

import {
  adminRepository,
  AdminPermissionError,
  AdminValidationError,
} from "../repositories/adminRepositories.ts";
import { productRepository } from "../repositories/productRepository.ts";
import { readOrders } from "../repositories/orderRepository.ts";
import { STORAGE_KEYS } from "../repositories/mockStore.ts";
import {
  canDeleteCategory,
  isLowStock,
  validateProductPricing,
} from "../admin/productValidation.ts";
import { escapeCsvCell, formatCsvCurrency, toCsv } from "../admin/csv.ts";
import {
  calculateEarningsTotals,
  getPayoutEligibleOn,
  isPayoutEligible,
} from "../admin/earnings.ts";
import {
  canRefundPayment,
  canVerifyPayment,
  getAllowedOrderActions,
} from "../../types/admin.ts";

/* ------------------------------------------------------------------ fixtures */

class MemoryStorage {
  #map = new Map();

  getItem(key) {
    return this.#map.has(key) ? this.#map.get(key) : null;
  }

  setItem(key, value) {
    this.#map.set(key, String(value));
  }

  removeItem(key) {
    this.#map.delete(key);
  }

  clear() {
    this.#map.clear();
  }

  key(index) {
    return [...this.#map.keys()][index] ?? null;
  }

  get length() {
    return this.#map.size;
  }
}

const storage = new MemoryStorage();
globalThis.localStorage = storage;
globalThis.window = {
  localStorage: storage,
  dispatchEvent: () => true,
  addEventListener: () => {},
  removeEventListener: () => {},
};

const NOW = new Date("2026-12-04T12:00:00.000Z");
const OLD_DELIVERED_AT = "2026-11-01T10:00:00.000Z";
const RECENT_DELIVERED_AT = "2026-12-03T10:00:00.000Z";

const sellerSeeds = [
  {
    id: "seller_account_meera",
    sellerId: "seller_meera",
    displayName: "Meera Studio",
    email: "meera@studio.in",
    businessName: "Meera Studio",
    city: "Jaipur",
    state: "Rajasthan",
    isActive: true,
    joinedAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
  },
  {
    id: "seller_account_priya",
    sellerId: "seller_priya",
    displayName: "Mitti Kala Arts",
    email: "priya@mittikala.in",
    businessName: "Mitti Kala Arts",
    city: "Jaipur",
    state: "Rajasthan",
    isActive: true,
    joinedAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
  },
];

const categorySeeds = [
  {
    id: "cat_flowers",
    name: "Flowers",
    slug: "flowers",
    description: "Paper flowers",
    iconName: "Flower2",
    displayOrder: 1,
    isActive: true,
    isPopular: true,
  },
  {
    id: "cat_empty",
    name: "Empty",
    slug: "empty",
    description: "No products yet",
    iconName: "Gift",
    displayOrder: 2,
    isActive: true,
    isPopular: false,
  },
];

function makeProduct(overrides = {}) {
  return {
    id: "prod_meera",
    sellerId: "seller_meera",
    sellerName: "Meera Studio",
    title: "Meera Paper Peony",
    slug: "meera-paper-peony",
    description: "Handmade paper peony",
    category: "Flowers",
    categoryId: "cat_flowers",
    categorySlug: "flowers",
    price: 1000,
    mrp: 1200,
    discountPercent: 17,
    images: ["art:peony"],
    stock: 5,
    stockQuantity: 5,
    inStock: true,
    tags: [],
    rating: 5,
    reviewCount: 2,
    isActive: true,
    isArchived: false,
    lowStockThreshold: 3,
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
    ...overrides,
  };
}

function makeItem({ id, sellerId, sellerName, itemTotal = 1000, payoutStatus = "pending" }) {
  return {
    id,
    productId: `prod_${sellerId.replace("seller_", "")}`,
    sellerId,
    sellerName,
    title: `${sellerName} handmade piece`,
    image: "art:piece",
    unitPrice: itemTotal,
    mrp: itemTotal + 200,
    quantity: 1,
    itemTotal,
    commissionRate: 0.1,
    platformCommission: Math.round(itemTotal * 0.1),
    sellerEarning: itemTotal - Math.round(itemTotal * 0.1),
    payoutStatus,
  };
}

function makeOrder({
  id = "ord_test",
  orderNumber = "CR-TEST-001",
  items,
  orderStatus = "delivered",
  paymentStatus = "paid",
  payoutStatus = "pending",
  deliveredAt = OLD_DELIVERED_AT,
  createdAt = "2026-11-01T09:00:00.000Z",
} = {}) {
  const orderItems = items || [
    makeItem({ id: "item_meera", sellerId: "seller_meera", sellerName: "Meera Studio" }),
  ];
  const itemsTotal = orderItems.reduce((sum, item) => sum + item.itemTotal, 0);
  const commission = orderItems.reduce((sum, item) => sum + item.platformCommission, 0);
  const earnings = orderItems.reduce((sum, item) => sum + item.sellerEarning, 0);
  const statusHistory =
    orderStatus === "delivered"
      ? [{ status: "delivered", timestamp: deliveredAt }]
      : [{ status: orderStatus, timestamp: createdAt }];

  return {
    id,
    orderNumber,
    userId: "usr_test",
    customerName: "Test Customer",
    customerEmail: "test@example.com",
    customerPhone: "9876543210",
    shippingAddress: {
      id: "addr_test",
      userId: "usr_test",
      fullName: "Test Customer",
      phone: "9876543210",
      pincode: "560001",
      addressLine1: "1 Test Street",
      city: "Bengaluru",
      state: "Karnataka",
      type: "home",
      isDefault: true,
    },
    items: orderItems,
    itemsTotal,
    discount: 0,
    deliveryFee: 0,
    platformFee: 0,
    totalPayable: itemsTotal,
    commissionRate: 0.1,
    commissionAmount: commission,
    sellerEarning: earnings,
    payoutStatus,
    paymentMethod: "razorpay",
    paymentStatus,
    orderStatus,
    statusHistory,
    tracking: {},
    createdAt,
    updatedAt: createdAt,
  };
}

function seed({
  products = [],
  orders = [],
  reviews = [],
  categories = categorySeeds,
  sellers = sellerSeeds,
  settings = {},
} = {}) {
  storage.setItem(STORAGE_KEYS.products, JSON.stringify(products));
  storage.setItem(STORAGE_KEYS.orders, JSON.stringify(orders));
  storage.setItem(STORAGE_KEYS.reviews, JSON.stringify(reviews));
  storage.setItem(STORAGE_KEYS.categories, JSON.stringify(categories));
  storage.setItem(STORAGE_KEYS.sellers, JSON.stringify(sellers));
  storage.setItem(STORAGE_KEYS.payouts, JSON.stringify([]));
  storage.setItem(STORAGE_KEYS.settings, JSON.stringify(settings));
}

beforeEach(() => {
  storage.clear();
});

/* ------------------------------------------------------------- scoping tests */

test("seller repositories only expose their own products and block cross-seller writes", async () => {
  seed({
    products: [
      makeProduct(),
      makeProduct({
        id: "prod_priya",
        sellerId: "seller_priya",
        sellerName: "Mitti Kala Arts",
        title: "Priya Clay Jhumka",
        slug: "priya-clay-jhumka",
        stock: 1,
      }),
    ],
  });

  const meeraProducts = await adminRepository.listProducts("seller", "seller_meera");
  assert.deepEqual(meeraProducts.products.map((product) => product.id), ["prod_meera"]);

  const adminProducts = await adminRepository.listProducts("admin", undefined);
  assert.equal(adminProducts.total, 2);

  assert.equal(await adminRepository.getProduct("seller", "seller_meera", "prod_priya"), null);

  await assert.rejects(
    () =>
      adminRepository.saveProduct(
        "seller",
        "seller_meera",
        {
          title: "Hijacked",
          slug: "hijacked",
          description: "",
          categoryId: "cat_flowers",
          sellerId: "seller_meera",
          price: 100,
          mrp: 200,
          stock: 1,
          images: [],
        },
        "prod_priya"
      ),
    (error) => error instanceof AdminPermissionError
  );

  await assert.rejects(
    () => adminRepository.listSellerAccounts("seller"),
    (error) => error instanceof AdminPermissionError
  );
});

test("seller order, review and earnings reads are scoped to their own items", async () => {
  const mixedOrder = makeOrder({
    id: "ord_mixed",
    orderNumber: "CR-MIXED-1",
    items: [
      makeItem({ id: "item_mixed_meera", sellerId: "seller_meera", sellerName: "Meera Studio" }),
      makeItem({ id: "item_mixed_priya", sellerId: "seller_priya", sellerName: "Mitti Kala Arts" }),
    ],
  });
  const priyaOrder = makeOrder({
    id: "ord_priya",
    orderNumber: "CR-PRIYA-1",
    items: [makeItem({ id: "item_priya", sellerId: "seller_priya", sellerName: "Mitti Kala Arts" })],
  });

  seed({
    products: [
      makeProduct(),
      makeProduct({
        id: "prod_priya",
        sellerId: "seller_priya",
        sellerName: "Mitti Kala Arts",
        title: "Priya Clay Jhumka",
        slug: "priya-clay-jhumka",
      }),
    ],
    orders: [mixedOrder, priyaOrder],
    reviews: [
      {
        id: "rev_meera",
        productId: "prod_meera",
        userId: "usr_1",
        userName: "Asha",
        rating: 5,
        title: "Lovely",
        comment: "Lovely",
        verifiedPurchase: true,
        createdAt: "2026-11-20T10:00:00.000Z",
      },
      {
        id: "rev_priya",
        productId: "prod_priya",
        userId: "usr_2",
        userName: "Ravi",
        rating: 4,
        title: "Nice",
        comment: "Nice",
        verifiedPurchase: true,
        createdAt: "2026-11-21T10:00:00.000Z",
      },
    ],
  });

  const orders = await adminRepository.listOrders("seller", "seller_meera");
  assert.deepEqual(orders.orders.map((order) => order.id), ["ord_mixed"]);
  assert.equal(orders.orders[0].items.length, 1);
  assert.equal(orders.orders[0].items[0].sellerId, "seller_meera");
  assert.equal(orders.orders[0].itemsTotal, 1000);

  assert.equal(await adminRepository.getOrder("seller", "seller_meera", "ord_priya"), null);
  await assert.rejects(
    () => adminRepository.updateOrderStatus("seller", "seller_meera", "ord_priya", "delivered"),
    (error) => error instanceof AdminPermissionError
  );

  const reviews = await adminRepository.listReviews("seller", "seller_meera");
  assert.deepEqual(reviews.reviews.map((review) => review.id), ["rev_meera"]);
  await assert.rejects(
    () => adminRepository.setReviewHidden("seller", "seller_meera", "rev_meera", true),
    (error) => error instanceof AdminPermissionError
  );

  const earnings = await adminRepository.getEarnings("seller", "seller_meera");
  assert.equal(earnings.summary.grossSales, 1000);
  assert.equal(earnings.summary.commissionDeducted, 100);
  assert.equal(earnings.summary.netEarnings, 900);
  assert.deepEqual(earnings.ledger.map((row) => row.orderId), ["ord_mixed"]);
  assert.equal(earnings.sellers.length, 0);

  const adminEarnings = await adminRepository.getEarnings("admin", undefined);
  assert.equal(adminEarnings.summary.grossSales, 3000);
  assert.equal(adminEarnings.summary.netEarnings, 2700);
  assert.equal(adminEarnings.sellers.length, 2);
});

/* --------------------------------------------------- order action permissions */

test("only valid order actions are offered per role and ownership", () => {
  const confirmed = makeOrder({ orderStatus: "confirmed" });
  assert.deepEqual(
    getAllowedOrderActions(confirmed, "seller", "seller_meera").map((action) => action.action),
    ["packed", "cancelled"]
  );
  assert.deepEqual(getAllowedOrderActions(confirmed, "seller", "seller_priya"), []);

  const verification = makeOrder({
    orderStatus: "payment_verification",
    paymentStatus: "verification",
  });
  assert.deepEqual(
    getAllowedOrderActions(verification, "admin").map((action) => action.action),
    ["confirmed", "cancelled"]
  );
  assert.deepEqual(getAllowedOrderActions(verification, "seller", "seller_meera"), []);

  const shipped = makeOrder({ orderStatus: "shipped" });
  assert.deepEqual(
    getAllowedOrderActions(shipped, "admin").map((action) => action.action),
    ["out_for_delivery", "delivered"]
  );

  assert.deepEqual(getAllowedOrderActions(makeOrder({ orderStatus: "delivered" }), "admin"), []);

  assert.equal(canVerifyPayment(verification, "admin"), true);
  assert.equal(canVerifyPayment(verification, "seller"), false);
  assert.equal(canVerifyPayment(makeOrder({ orderStatus: "confirmed" }), "admin"), false);

  const cancelledRefund = makeOrder({
    orderStatus: "cancelled",
    paymentStatus: "refund_pending",
  });
  assert.equal(canRefundPayment(cancelledRefund, "admin"), true);
  assert.equal(canRefundPayment(cancelledRefund, "seller"), false);
});

test("payment verification and refunds are admin-only and persist the new status", async () => {
  seed({
    orders: [
      makeOrder({
        id: "ord_verify",
        orderNumber: "CR-VERIFY-1",
        orderStatus: "payment_verification",
        paymentStatus: "verification",
      }),
      makeOrder({
        id: "ord_refund",
        orderNumber: "CR-REFUND-1",
        orderStatus: "cancelled",
        paymentStatus: "refund_pending",
      }),
    ],
  });

  await assert.rejects(
    () => adminRepository.verifyPayment("seller", "seller_meera", "ord_verify", "UTR123"),
    (error) => error instanceof AdminPermissionError
  );

  const verified = await adminRepository.verifyPayment(
    "admin",
    undefined,
    "ord_verify",
    "UTR 423891027364"
  );
  assert.equal(verified.orderStatus, "confirmed");
  assert.equal(verified.paymentStatus, "paid");
  assert.equal(verified.paymentReference, "UTR 423891027364");
  assert.equal(readOrders().find((order) => order.id === "ord_verify").orderStatus, "confirmed");

  await assert.rejects(
    () => adminRepository.refundPayment("seller", "seller_meera", "ord_refund", "Customer request"),
    (error) => error instanceof AdminPermissionError
  );

  const refunded = await adminRepository.refundPayment(
    "admin",
    undefined,
    "ord_refund",
    "Customer request"
  );
  assert.equal(refunded.paymentStatus, "refunded");
  assert.match(refunded.statusHistory.at(-1).note, /Refund processed/);
});

/* ----------------------------------------------------------- payout eligibility */

test("payout eligibility requires delivery plus the configured hold period", () => {
  const delivered = makeOrder({ deliveredAt: OLD_DELIVERED_AT });
  assert.equal(isPayoutEligible(delivered, 7, NOW), true);
  assert.equal(
    getPayoutEligibleOn(delivered, 7),
    "2026-11-08T10:00:00.000Z"
  );

  const recent = makeOrder({ deliveredAt: RECENT_DELIVERED_AT });
  assert.equal(isPayoutEligible(recent, 7, NOW), false);

  const shipped = makeOrder({ orderStatus: "shipped" });
  assert.equal(isPayoutEligible(shipped, 7, NOW), false);
});

test("markPayoutPaid rejects ineligible orders and writes a payout for eligible ones", async () => {
  seed({
    orders: [
      makeOrder({ id: "ord_eligible", orderNumber: "CR-ELIGIBLE-1" }),
      makeOrder({
        id: "ord_recent",
        orderNumber: "CR-RECENT-1",
        // Delivered one day ago so it is always inside the 7-day hold period,
        // no matter when the suite runs.
        deliveredAt: new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString(),
        createdAt: new Date(Date.now() - 2 * 24 * 60 * 60 * 1000).toISOString(),
      }),
    ],
    settings: { payoutHoldDays: 7 },
  });

  await assert.rejects(
    () =>
      adminRepository.markPayoutPaid(
        "seller",
        "seller_meera",
        "seller_meera",
        ["ord_eligible"],
        "UPI-123",
        "2026-12-04T00:00:00.000Z"
      ),
    (error) => error instanceof AdminPermissionError
  );

  await assert.rejects(
    () =>
      adminRepository.markPayoutPaid(
        "admin",
        undefined,
        "seller_meera",
        ["ord_recent"],
        "UPI-123",
        "2026-12-04T00:00:00.000Z"
      ),
    (error) => error instanceof AdminValidationError
  );

  const payout = await adminRepository.markPayoutPaid(
    "admin",
    undefined,
    "seller_meera",
    ["ord_eligible"],
    "UPI-123",
    "2026-12-04T00:00:00.000Z"
  );
  assert.equal(payout.amount, 900);
  assert.equal(payout.reference, "UPI-123");

  const paidOrder = readOrders().find((order) => order.id === "ord_eligible");
  assert.equal(paidOrder.items[0].payoutStatus, "paid");
  assert.equal(paidOrder.payoutStatus, "paid");

  const earnings = await adminRepository.getEarnings("admin", undefined);
  assert.equal(earnings.summary.paidOut, 900);
  assert.equal(earnings.summary.eligiblePayout, 0);
  assert.equal(earnings.summary.payoutHistory.length, 1);

  await assert.rejects(
    () =>
      adminRepository.markPayoutPaid(
        "admin",
        undefined,
        "seller_meera",
        ["ord_eligible"],
        "UPI-456",
        "2026-12-04T00:00:00.000Z"
      ),
    (error) => error instanceof AdminValidationError
  );
});

/* --------------------------------------------------------------- earnings math */

test("earnings use the stored commission fields and split paid, eligible and pending", () => {
  const mixed = makeOrder({
    items: [
      makeItem({ id: "item_a", sellerId: "seller_meera", sellerName: "Meera Studio" }),
      makeItem({
        id: "item_b",
        sellerId: "seller_priya",
        sellerName: "Mitti Kala Arts",
        itemTotal: 500,
        payoutStatus: "paid",
      }),
    ],
  });

  const totals = calculateEarningsTotals([mixed], undefined, 7, NOW);
  assert.equal(totals.grossSales, 1500);
  assert.equal(totals.commissionDeducted, 150);
  assert.equal(totals.netEarnings, 1350);
  assert.equal(totals.eligiblePayout, 900);
  assert.equal(totals.paidOut, 450);
  assert.equal(totals.pendingPayout, 0);
  assert.equal(totals.deliveredOrders, 1);

  const meeraOnly = calculateEarningsTotals([mixed], "seller_meera", 7, NOW);
  assert.equal(meeraOnly.grossSales, 1000);
  assert.equal(meeraOnly.commissionDeducted, 100);
  assert.equal(meeraOnly.netEarnings, 900);

  const fallbackItem = makeItem({
    id: "item_fallback",
    sellerId: "seller_meera",
    sellerName: "Meera Studio",
  });
  delete fallbackItem.platformCommission;
  delete fallbackItem.sellerEarning;
  const fallback = calculateEarningsTotals(
    [makeOrder({ items: [fallbackItem] })],
    undefined,
    7,
    NOW
  );
  assert.equal(fallback.commissionDeducted, 100);
  assert.equal(fallback.netEarnings, 900);
});

/* ----------------------------------------------------------- product validation */

test("price cannot exceed MRP and low stock uses the product threshold", async () => {
  assert.equal(validateProductPricing(1200, 1000).valid, false);
  assert.match(validateProductPricing(1200, 1000).error, /higher than MRP/);
  assert.equal(validateProductPricing(800, 1000).valid, true);
  assert.equal(validateProductPricing(800, 1000).discountPercent, 20);
  assert.equal(isLowStock(makeProduct({ stock: 3 })), true);
  assert.equal(isLowStock(makeProduct({ stock: 4 })), false);
  assert.equal(isLowStock(makeProduct({ stock: 1, lowStockThreshold: 0 })), false);
  assert.equal(isLowStock(makeProduct({ stock: 1, isArchived: true })), false);

  seed({ products: [], categories: categorySeeds });

  await assert.rejects(
    () =>
      adminRepository.saveProduct("admin", undefined, {
        title: "Overpriced Piece",
        slug: "overpriced-piece",
        description: "",
        categoryId: "cat_flowers",
        sellerId: "seller_meera",
        price: 1200,
        mrp: 1000,
        stock: 1,
        images: [],
      }),
    (error) => error instanceof AdminValidationError
  );
});

/* ------------------------------------------------------- category deletion guard */

test("categories with products cannot be deleted, empty categories can", async () => {
  seed({
    products: [makeProduct()],
    categories: categorySeeds,
  });

  assert.deepEqual(canDeleteCategory("cat_flowers", [makeProduct()]), {
    allowed: false,
    productCount: 1,
  });
  assert.deepEqual(canDeleteCategory("cat_empty", [makeProduct()]), {
    allowed: true,
    productCount: 0,
  });

  await assert.rejects(
    () => adminRepository.deleteCategory("admin", undefined, "cat_flowers"),
    (error) => error instanceof AdminValidationError
  );

  await adminRepository.deleteCategory("admin", undefined, "cat_empty");
  const categories = await adminRepository.listCategories("admin");
  assert.deepEqual(categories.map((category) => category.id), ["cat_flowers"]);
});

/* ------------------------------------------------------------------- CSV */

test("CSV escaping handles commas, quotes and newlines; INR is formatted", () => {
  assert.equal(escapeCsvCell("plain"), "plain");
  assert.equal(escapeCsvCell("a,b"), '"a,b"');
  assert.equal(escapeCsvCell('say "hi"'), '"say ""hi"""');
  assert.equal(escapeCsvCell("line\nbreak"), '"line\nbreak"');
  assert.equal(escapeCsvCell(null), "");

  const csv = toCsv(["Order", "Amount"], [["CR-1", 1499], ["CR,2", 500]]);
  assert.equal(csv, 'Order,Amount\r\nCR-1,1499\r\n"CR,2",500');
  assert.match(formatCsvCurrency(123456), /₹/);
  assert.match(formatCsvCurrency(123456), /1,23,456/);
});

/* -------------------------------------------------- review moderation + storefront */

test("hiding a review recalculates product ratings and removes it from the storefront", async () => {
  seed({
    products: [makeProduct({ rating: 5, reviewCount: 2 })],
    reviews: [
      {
        id: "rev_five",
        productId: "prod_meera",
        userId: "usr_1",
        userName: "Asha",
        rating: 5,
        title: "Perfect",
        comment: "Perfect",
        verifiedPurchase: true,
        createdAt: "2026-11-20T10:00:00.000Z",
      },
      {
        id: "rev_one",
        productId: "prod_meera",
        userId: "usr_2",
        userName: "Ravi",
        rating: 1,
        title: "Not for me",
        comment: "Not for me",
        verifiedPurchase: true,
        createdAt: "2026-11-21T10:00:00.000Z",
      },
    ],
  });

  await adminRepository.setReviewHidden("admin", undefined, "rev_one", true);

  const hidden = await adminRepository.listReviews("admin", undefined, {
    visibility: "hidden",
  });
  assert.deepEqual(hidden.reviews.map((review) => review.id), ["rev_one"]);

  const products = await adminRepository.listProducts("admin", undefined);
  assert.equal(products.products[0].rating, 5);
  assert.equal(products.products[0].reviewCount, 1);

  const summary = await productRepository.getReviewSummary("prod_meera");
  assert.equal(summary.total, 1);
  assert.equal(summary.average, 5);

  const visibleReviews = await productRepository.getReviews("prod_meera");
  assert.deepEqual(visibleReviews.reviews.map((review) => review.id), ["rev_five"]);
});

/* ---------------------------------------------------------------- settings */

test("admin settings persist for the storefront and remain admin-only", async () => {
  seed({ settings: {} });

  const defaults = await adminRepository.getSettings("admin");
  const updated = await adminRepository.updateSettings("admin", undefined, {
    ...defaults,
    announcement: { ...defaults.announcement, text: "Festive sale is live" },
    freeDeliveryThreshold: 1499,
    commissionRate: 0.15,
    payoutHoldDays: 10,
  });

  assert.equal(updated.commissionRate, 0.15);
  assert.equal(updated.freeDeliveryThreshold, 1499);
  assert.equal(
    adminRepository.getSettingsSyncForOrders().announcement.text,
    "Festive sale is live"
  );

  await assert.rejects(
    () => adminRepository.updateSettings("seller", "seller_meera", updated),
    (error) => error instanceof AdminPermissionError
  );
  await assert.rejects(
    () => adminRepository.getSettings("seller"),
    (error) => error instanceof AdminPermissionError
  );
});
