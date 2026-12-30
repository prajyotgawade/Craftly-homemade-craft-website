import type { Order, Review } from "../types";

export interface ReviewEligibilityResult {
  canReview: boolean;
  eligibleOrderId?: string;
  alreadyReviewed: boolean;
  reason?: "NOT_DELIVERED" | "ALREADY_REVIEWED";
}

/**
 * Determines whether a signed-in user can leave a verified purchase review for a product.
 * Rule: Only users with a delivered order containing `productId` may review,
 * and at most once per product per delivered order.
 */
export function getReviewEligibility(
  orders: Pick<Order, "id" | "userId" | "orderStatus" | "items">[],
  reviews: Pick<Review, "productId" | "userId" | "orderId">[],
  userId: string,
  productId: string
): ReviewEligibilityResult {
  if (!userId || !productId) {
    return { canReview: false, alreadyReviewed: false, reason: "NOT_DELIVERED" };
  }

  const deliveredOrdersWithProduct = orders.filter(
    (order) =>
      order.userId === userId &&
      order.orderStatus === "delivered" &&
      order.items.some((item) => item.productId === productId)
  );

  if (deliveredOrdersWithProduct.length === 0) {
    return {
      canReview: false,
      alreadyReviewed: false,
      reason: "NOT_DELIVERED",
    };
  }

  const userProductReviews = reviews.filter(
    (r) => r.productId === productId && r.userId === userId
  );

  const unreviewedOrder = deliveredOrdersWithProduct.find((order) => {
    const reviewedForThisOrder = userProductReviews.some(
      (r) => r.orderId === order.id
    );
    return !reviewedForThisOrder;
  });

  if (!unreviewedOrder) {
    return {
      canReview: false,
      alreadyReviewed: true,
      reason: "ALREADY_REVIEWED",
    };
  }

  return {
    canReview: true,
    eligibleOrderId: unreviewedOrder.id,
    alreadyReviewed: false,
  };
}
