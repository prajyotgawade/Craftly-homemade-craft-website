import type { Review, ReviewSummary } from "../types";

const emptyDistribution = (): ReviewSummary["distribution"] => ({
  1: 0,
  2: 0,
  3: 0,
  4: 0,
  5: 0,
});

/** Calculates an average using visible (not hidden) reviews only. */
export function calculateReviewSummary(
  reviews: Review[],
  productId?: string
): ReviewSummary {
  const visible = reviews.filter(
    (review) => !review.isHidden && (!productId || review.productId === productId)
  );

  if (visible.length === 0) {
    return { average: 0, total: 0, distribution: emptyDistribution() };
  }

  const distribution = emptyDistribution();
  let sum = 0;

  for (const review of visible) {
    const rating = Math.min(5, Math.max(1, Math.round(review.rating))) as
      | 1
      | 2
      | 3
      | 4
      | 5;
    distribution[rating] += 1;
    sum += review.rating;
  }

  return {
    average: Number((sum / visible.length).toFixed(1)),
    total: visible.length,
    distribution,
  };
}
