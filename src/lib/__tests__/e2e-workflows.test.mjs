import test, { beforeEach } from "node:test";
import assert from "node:assert/strict";

import {
  adminRepository,
  AdminPermissionError,
} from "../repositories/adminRepositories.ts";
import { categoryRepository } from "../repositories/categoryRepository.ts";
import { productRepository } from "../repositories/productRepository.ts";
import { bannerRepository } from "../repositories/bannerRepository.ts";
import { orderRepository } from "../repositories/orderRepository.ts";
import { notificationRepository } from "../repositories/notificationRepository.ts";
import { MockAddressRepository } from "../repositories/addressRepository.ts";
import { getReviewEligibility } from "../reviewEligibility.ts";
import { STORAGE_KEYS } from "../repositories/mockStore.ts";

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
}

const storage = new MemoryStorage();
globalThis.localStorage = storage;
globalThis.CustomEvent = class CustomEvent {
  constructor(type, init = {}) {
    this.type = type;
    this.detail = init.detail;
  }
};
globalThis.window = {
  localStorage: storage,
  dispatchEvent: () => true,
  addEventListener: () => {},
  removeEventListener: () => {},
};

beforeEach(() => {
  storage.clear();
});

test("fresh store starts completely free of hardcoded demo data", async () => {
  const [cats, banners, prods, orders] = await Promise.all([
    categoryRepository.getAll(),
    bannerRepository.getActive(),
    productRepository.getProducts({ page: 1, limit: 20 }),
    orderRepository.getOrdersByUser("any_user"),
  ]);

  assert.equal(cats.length, 0);
  assert.equal(banners.length, 0);
  assert.equal(prods.products.length, 0);
  assert.equal(orders.length, 0);
});

test("full Admin -> Seller -> Buyer -> Payout lifecycle works cleanly end-to-end", async () => {
  const addressRepo = new MockAddressRepository();

  // 1. Admin sets up store: banner, category, seller account, and settings
  const banner = await adminRepository.saveBanner("admin", undefined, {
    badge: "Studio Launch",
    title: "Fresh Handcrafted Collection",
    subtitle: "Made by independent creators.",
    ctaText: "Shop Now",
    ctaLink: "/categories",
    bgGradient: "from-[#C8553D] via-[#B84E37] to-[#8C3A27]",
    patternType: "floral",
    isActive: true,
  });
  assert.ok(banner.id);

  const category = await adminRepository.saveCategory("admin", undefined, {
    name: "Ceramic Pottery",
    slug: "ceramic-pottery",
    description: "Wheel-thrown stoneware",
    iconName: "Palette",
    colorTheme: "from-amber-100 to-orange-50",
    isActive: true,
    isPopular: true,
  });
  assert.equal(category.slug, "ceramic-pottery");

  const seller = await adminRepository.saveSeller("admin", undefined, {
    displayName: "Kala Pottery",
    email: "kala@example.com",
    phone: "9876501234",
    city: "Jaipur",
    state: "Rajasthan",
    payoutUpiId: "kala@okaxis",
    isActive: true,
  });
  assert.ok(seller.sellerId);

  // Non-admin seller cannot create categories or banners
  await assert.rejects(
    () =>
      adminRepository.saveCategory("seller", seller.sellerId, {
        name: "Blocked",
        slug: "blocked",
        isActive: true,
        isPopular: false,
      }),
    AdminPermissionError
  );

  // 2. Seller creates a product for their own studio (empty highlights/specs filtered cleanly)
  const product = await adminRepository.saveProduct(
    "seller",
    seller.sellerId,
    {
      title: "Terracotta Chai Kulhad Set",
      slug: "terracotta-chai-kulhad-set",
      description: "Handcrafted clay cups fired in a traditional kiln for earthy aroma.",
      categoryId: category.id,
      sellerId: seller.sellerId,
      price: 499,
      mrp: 699,
      stock: 5,
      lowStockThreshold: 2,
      images: [{ url: "https://ik.imagekit.io/craftly/products/kulhad.jpg", fileId: "f1" }],
      highlights: ["Kiln-fired natural clay"],
      specifications: [{ label: "Capacity", value: "150 ml each" }],
      weightGrams: 400,
      lengthCm: 16,
      widthCm: 12,
      heightCm: 10,
      isNew: true,
      isBestseller: false,
      isFeatured: false,
      isActive: true,
    }
  );
  assert.equal(product.sellerId, seller.sellerId);
  assert.equal(product.stock, 5);

  // Storefront immediately sees the new product and category
  const storefrontCatalog = await productRepository.getProducts({ category: category.slug });
  assert.equal(storefrontCatalog.products.length, 1);
  assert.equal(storefrontCatalog.products[0].id, product.id);

  // 3. Buyer adds an address & places a Manual UPI order for 2 units
  const buyerId = "buyer_real_01";
  const address = await addressRepo.create({
    userId: buyerId,
    fullName: "Riya Verma",
    phone: "9811122233",
    pincode: "110001",
    addressLine1: "24 Artisan Enclave",
    city: "New Delhi",
    state: "Delhi",
    type: "home",
    isDefault: true,
  });
  assert.equal(address.isDefault, true);

  const createdOrder = await orderRepository.createOrder({
    userId: buyerId,
    customerName: "Riya Verma",
    customerEmail: "riya@example.com",
    customerPhone: "9811122233",
    items: [
      {
        productId: product.id,
        quantity: 2,
        expectedUnitPrice: 499,
      },
    ],
    shippingAddress: address,
    paymentMethod: "manual_upi",
    idempotencyKey: "chk_e2e_test_key_01",
  });

  // 499 * 2 = 998 (< 999 free delivery threshold) -> 60 delivery fee => 1058 total
  assert.equal(createdOrder.itemsTotal, 998);
  assert.equal(createdOrder.deliveryFee, 60);
  assert.equal(createdOrder.totalPayable, 1058);
  assert.equal(createdOrder.commissionAmount, 100); // round(998 * 0.10)
  assert.equal(createdOrder.sellerEarning, 898); // 998 - 100
  assert.equal(createdOrder.orderStatus, "pending_payment");

  // Attempting to order more than available stock is rejected
  await assert.rejects(
    () =>
      orderRepository.createOrder({
        userId: buyerId,
        customerName: "Riya Verma",
        customerEmail: "riya@example.com",
        customerPhone: "9811122233",
        items: [{ productId: product.id, quantity: 99, expectedUnitPrice: 499 }],
        shippingAddress: address,
        paymentMethod: "manual_upi",
        idempotencyKey: "chk_e2e_over_stock",
      }),
    /out of stock|exceed available quantity/i
  );

  // Stock remains authoritative in storage
  const productAfterOrder = await productRepository.getProductById(product.id);
  assert.equal(productAfterOrder?.stock, 5);

  // Buyer submits 12-digit UTR -> status moves to payment_verification
  const verifyingOrder = await orderRepository.updatePaymentStatus(createdOrder.id, {
    paymentMethod: "manual_upi",
    paymentStatus: "verification",
    orderStatus: "payment_verification",
    paymentReference: "432198765432",
  });
  assert.equal(verifyingOrder.orderStatus, "payment_verification");

  // 4. Seller cannot verify payment (admin-only); Admin verifies payment -> confirmed
  await assert.rejects(
    () =>
      adminRepository.verifyPayment("seller", seller.sellerId, createdOrder.id, "432198765432"),
    AdminPermissionError
  );

  const confirmed = await adminRepository.verifyPayment(
    "admin",
    undefined,
    createdOrder.id,
    "432198765432"
  );
  assert.equal(confirmed.orderStatus, "confirmed");
  assert.equal(confirmed.paymentStatus, "paid");

  // 5. Seller sees order, packs, ships, and delivers
  const sellerOrders = await adminRepository.listOrders("seller", seller.sellerId, {});
  assert.equal(sellerOrders.orders.length, 1);

  await adminRepository.updateOrderStatus(
    "seller",
    seller.sellerId,
    createdOrder.id,
    "packed"
  );
  await adminRepository.shipOrder(
    "seller",
    seller.sellerId,
    createdOrder.id,
    "Delhivery",
    "DLV-102938475"
  );
  const delivered = await adminRepository.updateOrderStatus(
    "seller",
    seller.sellerId,
    createdOrder.id,
    "delivered"
  );
  assert.equal(delivered.orderStatus, "delivered");

  // 6. Buyer notifications & review eligibility unlock after delivery
  const notifications = await notificationRepository.listByUser(buyerId);
  assert.ok(notifications.length >= 5);

  const buyerOrders = await orderRepository.getOrdersByUser(buyerId);
  assert.equal(buyerOrders.length, 1);

  const beforeReview = getReviewEligibility(buyerOrders, [], buyerId, product.id);
  assert.equal(beforeReview.canReview, true);

  const review = await productRepository.addReview({
    productId: product.id,
    userId: buyerId,
    orderId: createdOrder.id,
    authorName: "Riya Verma",
    rating: 5,
    title: "Authentic earthy chai flavor",
    comment: "Packed carefully and arrived unbroken. Love using these kulhads.",
  });
  assert.equal(review.verifiedPurchase, true);

  const afterReview = getReviewEligibility(buyerOrders, [review], buyerId, product.id);
  assert.equal(afterReview.canReview, false);
  assert.equal(afterReview.reason, "ALREADY_REVIEWED");

  // 7. Admin dashboard & earnings reflect real order revenue & commission
  const dashboard = await adminRepository.getDashboardData("admin", undefined, "all");
  assert.equal(dashboard.stats.orders, 1);
  assert.equal(dashboard.stats.revenue, 998);
  assert.equal(dashboard.stats.commissionEarned, 100);

  // Clean check that seller storage has clean earnings ledger row
  const earnings = await adminRepository.getEarnings("seller", seller.sellerId, {});
  assert.equal(earnings.ledger.length, 1);
  assert.equal(earnings.ledger[0].netEarnings, 898);
  assert.ok(storage.getItem(STORAGE_KEYS.orders));
});
