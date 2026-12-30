import test from "node:test";
import assert from "node:assert/strict";
import {
  getAllowedNextStatuses,
  isOrderTransitionAllowed,
  canCancelOrder,
  resolvePaymentStatusOnCancellation,
} from "../orderStatus.ts";
import {
  ORDER_STATUS_TO_NOTIFICATION_TYPE,
  renderNotificationTemplate,
  countUnreadNotifications,
  formatUnreadBadgeCount,
  groupNotificationsByDate,
} from "../notifications.ts";
import { getReviewEligibility } from "../reviewEligibility.ts";

test("order status transitions allow valid paths and reject invalid or final ones", () => {
  // Allowed forward transitions
  assert.equal(isOrderTransitionAllowed("pending_payment", "payment_verification"), true);
  assert.equal(isOrderTransitionAllowed("pending_payment", "confirmed"), true);
  assert.equal(isOrderTransitionAllowed("pending_payment", "cancelled"), true);

  assert.equal(isOrderTransitionAllowed("payment_verification", "confirmed"), true);
  assert.equal(isOrderTransitionAllowed("payment_verification", "cancelled"), true);

  assert.equal(isOrderTransitionAllowed("confirmed", "packed"), true);
  assert.equal(isOrderTransitionAllowed("confirmed", "cancelled"), true);

  assert.equal(isOrderTransitionAllowed("packed", "shipped"), true);
  assert.equal(isOrderTransitionAllowed("packed", "cancelled"), true);

  assert.equal(isOrderTransitionAllowed("shipped", "out_for_delivery"), true);
  assert.equal(isOrderTransitionAllowed("shipped", "delivered"), true);

  assert.equal(isOrderTransitionAllowed("out_for_delivery", "delivered"), true);

  // Forbidden transitions (backwards, skipping, or from final states)
  assert.equal(isOrderTransitionAllowed("pending_payment", "shipped"), false);
  assert.equal(isOrderTransitionAllowed("confirmed", "delivered"), false);
  assert.equal(isOrderTransitionAllowed("shipped", "cancelled"), false);
  assert.equal(isOrderTransitionAllowed("out_for_delivery", "cancelled"), false);

  assert.deepEqual(getAllowedNextStatuses("delivered"), []);
  assert.deepEqual(getAllowedNextStatuses("cancelled"), []);
  assert.equal(isOrderTransitionAllowed("delivered", "cancelled"), false);
  assert.equal(isOrderTransitionAllowed("cancelled", "confirmed"), false);
});

test("cancellation rules enforce allowed statuses and set refund_pending for paid orders", () => {
  assert.equal(canCancelOrder("pending_payment"), true);
  assert.equal(canCancelOrder("payment_verification"), true);
  assert.equal(canCancelOrder("confirmed"), true);

  assert.equal(canCancelOrder("packed"), false);
  assert.equal(canCancelOrder("shipped"), false);
  assert.equal(canCancelOrder("out_for_delivery"), false);
  assert.equal(canCancelOrder("delivered"), false);
  assert.equal(canCancelOrder("cancelled"), false);

  // Paid order triggers refund_pending; unpaid keeps original payment status
  assert.equal(resolvePaymentStatusOnCancellation("paid"), "refund_pending");
  assert.equal(resolvePaymentStatusOnCancellation("pending"), "pending");
  assert.equal(resolvePaymentStatusOnCancellation("verification"), "verification");
});

test("notification templates generate messages for every order status", () => {
  const statuses = [
    "pending_payment",
    "payment_verification",
    "confirmed",
    "packed",
    "shipped",
    "out_for_delivery",
    "delivered",
    "cancelled",
  ];

  for (const status of statuses) {
    const notifType = ORDER_STATUS_TO_NOTIFICATION_TYPE[status];
    assert.ok(notifType, `Expected notification type for ${status}`);
    const rendered = renderNotificationTemplate(notifType, {
      orderNumber: "CR-2026-0001",
      amount: 1499,
      reason: "Changed my mind",
    });
    assert.ok(rendered.title.length > 0);
    assert.ok(rendered.message.includes("CR-2026-0001"));
  }

  const refundNotif = renderNotificationTemplate("refund_initiated", {
    orderNumber: "CR-2026-0001",
  });
  assert.match(refundNotif.message, /5–7 business days/);
});

test("getReviewEligibility enforces delivered order and one review per product per order", () => {
  const orders = [
    {
      id: "ord_shipped",
      userId: "usr_1",
      orderStatus: "shipped",
      items: [{ productId: "prod_1" }],
    },
    {
      id: "ord_delivered_1",
      userId: "usr_1",
      orderStatus: "delivered",
      items: [{ productId: "prod_2" }],
    },
  ];

  // Product in shipped (not delivered) order -> ineligible
  const resShipped = getReviewEligibility(orders, [], "usr_1", "prod_1");
  assert.equal(resShipped.canReview, false);
  assert.equal(resShipped.reason, "NOT_DELIVERED");

  // Product in delivered order with no prior review -> eligible
  const resDelivered = getReviewEligibility(orders, [], "usr_1", "prod_2");
  assert.equal(resDelivered.canReview, true);
  assert.equal(resDelivered.eligibleOrderId, "ord_delivered_1");

  // Already reviewed for that delivered order -> blocked
  const reviews = [
    { productId: "prod_2", userId: "usr_1", orderId: "ord_delivered_1" },
  ];
  const resDuplicate = getReviewEligibility(orders, reviews, "usr_1", "prod_2");
  assert.equal(resDuplicate.canReview, false);
  assert.equal(resDuplicate.alreadyReviewed, true);
  assert.equal(resDuplicate.reason, "ALREADY_REVIEWED");

  // Second delivered order for same product -> eligible for that second order
  const twoDeliveredOrders = [
    ...orders,
    {
      id: "ord_delivered_2",
      userId: "usr_1",
      orderStatus: "delivered",
      items: [{ productId: "prod_2" }],
    },
  ];
  const resSecondOrder = getReviewEligibility(
    twoDeliveredOrders,
    reviews,
    "usr_1",
    "prod_2"
  );
  assert.equal(resSecondOrder.canReview, true);
  assert.equal(resSecondOrder.eligibleOrderId, "ord_delivered_2");
});

test("unread notification count, badge formatting, and date grouping work accurately", () => {
  const items = [
    { id: "1", isRead: false, createdAt: "2026-12-02T10:00:00.000Z" },
    { id: "2", isRead: true, createdAt: "2026-12-02T08:00:00.000Z" },
    { id: "3", isRead: false, createdAt: "2026-12-01T14:00:00.000Z" },
  ];

  assert.equal(countUnreadNotifications(items), 2);
  assert.equal(formatUnreadBadgeCount(0), null);
  assert.equal(formatUnreadBadgeCount(4), "4");
  assert.equal(formatUnreadBadgeCount(9), "9");
  assert.equal(formatUnreadBadgeCount(10), "9+");

  const grouped = groupNotificationsByDate(items, new Date("2026-12-02T12:00:00.000Z"));
  assert.equal(grouped.today.length, 2);
  assert.equal(grouped.earlier.length, 1);
});
