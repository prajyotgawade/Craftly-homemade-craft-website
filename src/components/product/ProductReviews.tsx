"use client";

import React, { useState, useEffect, useCallback } from "react";
import { motion } from "framer-motion";
import { Star, ShieldCheck, PenSquare, ArrowUpDown, UserCheck } from "lucide-react";
import { Review, ReviewSummary, ReviewSortOption } from "@/types";
import { Rating } from "@/components/ui/Rating";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { BottomSheet } from "@/components/ui/BottomSheet";
import { Input } from "@/components/ui/Input";
import { EmptyState } from "@/components/ui/EmptyState";
import { GoogleSignInButton } from "@/components/auth/GoogleSignInButton";
import { UserAvatar } from "@/components/auth/UserAvatar";
import { useAuth } from "@/context/AuthContext";
import { productRepository } from "@/lib/repositories/productRepository";
import { orderRepository } from "@/lib/repositories/orderRepository";
import { getReviewEligibility, ReviewEligibilityResult } from "@/lib/reviewEligibility";
import { isSupabaseMode } from "@/lib/config/dataMode";
import { useToast } from "@/components/ui/Toast";

export interface ProductReviewsProps {
  productId: string;
  initialSummary: ReviewSummary;
  initialReviews: Review[];
}

export const ProductReviews: React.FC<ProductReviewsProps> = ({
  productId,
  initialSummary,
  initialReviews,
}) => {
  const [summary, setSummary] = useState<ReviewSummary>(initialSummary);
  const [reviews, setReviews] = useState<Review[]>(initialReviews);
  const [sort, setSort] = useState<ReviewSortOption>("recent");
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(initialReviews.length < initialSummary.total);
  const [isLoadingMore, setIsLoadingMore] = useState(false);

  // Review Form Modal / BottomSheet
  const [isWriteOpen, setIsWriteOpen] = useState(false);
  const [isLoginModalOpen, setIsLoginModalOpen] = useState(false);
  const [formRating, setFormRating] = useState(5);
  const [formName, setFormName] = useState("");
  const [formTitle, setFormTitle] = useState("");
  const [formComment, setFormComment] = useState("");
  const [formErrors, setFormErrors] = useState<{ [key: string]: string }>({});
  const [isSubmitting, setIsSubmitting] = useState(false);

  const { user, isAuthenticated } = useAuth();
  const { showToast } = useToast();

  const [eligibility, setEligibility] = useState<ReviewEligibilityResult | null>(null);
  const [ineligibleNotice, setIneligibleNotice] = useState<string | null>(null);

  const checkUserEligibility = useCallback(
    async (userId: string): Promise<ReviewEligibilityResult> => {
      if (isSupabaseMode()) {
        const { checkReviewEligibilityAction } = await import(
          "@/lib/actions/commerceActions"
        );
        const result = await checkReviewEligibilityAction(productId);
        if (result.ok) {
          setEligibility(result.data);
          return result.data;
        }
        const fallback: ReviewEligibilityResult = {
          canReview: false,
          alreadyReviewed: false,
          reason: "NOT_DELIVERED",
        };
        setEligibility(fallback);
        return fallback;
      }

      const [userOrders, allProductReviews] = await Promise.all([
        orderRepository.getOrdersByUser(userId),
        productRepository.getReviews(productId, { page: 1, limit: 200 }),
      ]);
      const result = getReviewEligibility(
        userOrders,
        allProductReviews.reviews,
        userId,
        productId
      );
      setEligibility(result);
      return result;
    },
    [productId]
  );

  useEffect(() => {
    if (!isAuthenticated || !user) {
      setEligibility(null);
      setIneligibleNotice(null);
      return;
    }
    checkUserEligibility(user.id);
  }, [isAuthenticated, user, checkUserEligibility]);

  const handleOpenWrite = async () => {
    if (!isAuthenticated || !user) {
      setIsLoginModalOpen(true);
      return;
    }

    const res = await checkUserEligibility(user.id);
    if (!res.canReview) {
      const message =
        res.reason === "ALREADY_REVIEWED"
          ? "You have already reviewed this product for your delivered order."
          : "Only customers who received this product can review it.";
      setIneligibleNotice(message);
      showToast({
        type: "info",
        title: "Review restricted",
        description: message,
      });
      return;
    }

    setIneligibleNotice(null);
    setFormName(user.name || "");
    setIsWriteOpen(true);
  };

  const loadReviews = useCallback(
    async (sortOption: ReviewSortOption) => {
      const res = await productRepository.getReviews(productId, {
        sort: sortOption,
        page: 1,
        limit: 5,
      });
      setReviews(res.reviews);
      setHasMore(res.hasMore);
      setPage(1);
    },
    [productId]
  );

  const handleSortChange = (newSort: ReviewSortOption) => {
    setSort(newSort);
    loadReviews(newSort);
  };

  const handleLoadMore = async () => {
    setIsLoadingMore(true);
    const nextPage = page + 1;
    try {
      const res = await productRepository.getReviews(productId, {
        sort,
        page: nextPage,
        limit: 5,
      });
      setReviews((prev) => [...prev, ...res.reviews]);
      setHasMore(res.hasMore);
      setPage(nextPage);
    } finally {
      setIsLoadingMore(false);
    }
  };

  const handleSubmitReview = async (e: React.FormEvent) => {
    e.preventDefault();
    const errors: { [key: string]: string } = {};

    if (!formName.trim()) errors.name = "Please enter your name.";
    if (!formTitle.trim()) errors.title = "Please enter a headline for your review.";
    if (!formComment.trim() || formComment.trim().length < 10) {
      errors.comment = "Please write at least 10 characters detailing your experience.";
    }

    if (Object.keys(errors).length > 0) {
      setFormErrors(errors);
      return;
    }

    setIsSubmitting(true);
    try {
      const created = await productRepository.addReview({
        productId,
        userId: user?.id,
        orderId: eligibility?.eligibleOrderId,
        rating: formRating,
        title: formTitle,
        comment: formComment,
        authorName: user?.name || formName,
      });

      // Optimistic update + re-check eligibility
      setReviews((prev) => [created, ...prev]);
      const newSum = await productRepository.getReviewSummary(productId);
      setSummary(newSum);
      if (user) {
        await checkUserEligibility(user.id);
      }

      showToast({
        type: "success",
        title: "Review Published!",
        description: "Thank you for supporting our independent artisan creators.",
      });

      setIsWriteOpen(false);
      setFormTitle("");
      setFormComment("");
      setFormRating(5);
      setFormErrors({});
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <section id="reviews-section" className="space-y-6 pt-4 border-t border-border">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-h2 font-bold text-text-primary">
            Customer Reviews & Ratings
          </h2>
          <p className="text-caption text-text-secondary">
            Verified feedback from patrons who purchased this handmade craft
          </p>
        </div>

        <Button
          variant="secondary"
          size="md"
          onClick={handleOpenWrite}
          leftIcon={<PenSquare className="w-4 h-4 text-primary" />}
          className="self-start sm:self-auto"
        >
          Write a Review
        </Button>
      </div>

      {ineligibleNotice && (
        <div
          role="status"
          className="p-3.5 rounded-2xl bg-surface-soft border border-border/80 text-caption text-text-secondary flex items-center gap-2"
        >
          <ShieldCheck className="w-4 h-4 text-primary shrink-0" />
          <span>{ineligibleNotice}</span>
        </div>
      )}

      {/* RATING SUMMARY CARD */}
      <div className="p-5 sm:p-6 rounded-3xl bg-surface border border-border shadow-soft-xs grid grid-cols-1 md:grid-cols-12 gap-6 items-center">
        {/* Left score block */}
        <div className="md:col-span-4 flex flex-col items-center justify-center text-center p-3 sm:border-r border-border/60">
          <span className="text-display-lg font-bold text-text-primary leading-none">
            {summary.average.toFixed(1)}
          </span>
          <div className="my-2">
            <Rating value={summary.average} size="lg" />
          </div>
          <span className="text-caption text-text-secondary">
            Based on {summary.total} verified patron rating{summary.total === 1 ? "" : "s"}
          </span>
        </div>

        {/* Right Distribution Bars */}
        <div className="md:col-span-8 space-y-2">
          {[5, 4, 3, 2, 1].map((star) => {
            const count = summary.distribution[star as 1 | 2 | 3 | 4 | 5] || 0;
            const percentage = summary.total > 0 ? Math.round((count / summary.total) * 100) : 0;

            return (
              <div key={star} className="flex items-center gap-3 text-caption">
                <span className="w-12 font-medium text-text-secondary flex items-center gap-1 shrink-0">
                  {star} <Star className="w-3.5 h-3.5 fill-secondary text-secondary inline" />
                </span>

                <div className="flex-1 h-2 rounded-full bg-surface-soft overflow-hidden">
                  <motion.div
                    initial={{ width: 0 }}
                    whileInView={{ width: `${percentage}%` }}
                    viewport={{ once: true }}
                    transition={{ duration: 0.6, ease: "easeOut" }}
                    className="h-full bg-secondary rounded-full"
                  />
                </div>

                <span className="w-10 text-right text-text-muted font-mono text-[11px] shrink-0">
                  {count}
                </span>
              </div>
            );
          })}
        </div>
      </div>

      {/* REVIEWS LIST TOOLBAR */}
      <div className="flex items-center justify-between pt-2">
        <h3 className="text-body-sm font-semibold text-text-primary">
          Showing {reviews.length} of {summary.total} Reviews
        </h3>

        {/* Sort Chips */}
        <div className="flex items-center gap-1.5">
          <span className="text-caption text-text-muted hidden sm:inline-block">
            Sort by:
          </span>
          {(
            [
              { id: "recent", label: "Most Recent" },
              { id: "highest", label: "Highest" },
              { id: "lowest", label: "Lowest" },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => handleSortChange(item.id)}
              className={`px-2.5 py-1 rounded-lg text-caption transition-colors ${
                sort === item.id
                  ? "bg-primary-subtle text-primary font-semibold"
                  : "text-text-secondary hover:text-text-primary hover:bg-surface-soft"
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      {/* REVIEWS LIST */}
      {reviews.length > 0 ? (
        <div className="space-y-4">
          {reviews.map((rev) => (
            <div
              key={rev.id}
              className="p-4 sm:p-5 rounded-2xl bg-surface border border-border/70 space-y-2.5 shadow-soft-xs"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-body-sm font-semibold text-text-primary">
                      {rev.userName}
                    </span>
                    {rev.verifiedPurchase && (
                      <Badge variant="success" size="sm" dot>
                        Verified Buyer
                      </Badge>
                    )}
                  </div>
                  <Rating value={rev.rating} size="sm" />
                </div>

                <span className="text-caption-xs text-text-muted">
                  {new Date(rev.createdAt).toLocaleDateString("en-IN", {
                    month: "short",
                    day: "numeric",
                    year: "numeric",
                  })}
                </span>
              </div>

              <h4 className="text-body-sm font-semibold text-text-primary">
                {rev.title}
              </h4>
              <p className="text-body-sm text-text-secondary leading-relaxed">
                {rev.comment}
              </p>
            </div>
          ))}

          {hasMore && (
            <div className="flex justify-center pt-2">
              <Button
                variant="secondary"
                size="md"
                isLoading={isLoadingMore}
                onClick={handleLoadMore}
                className="min-w-[160px]"
              >
                Load More Reviews
              </Button>
            </div>
          )}
        </div>
      ) : (
        <EmptyState
          title="No reviews yet"
          description="Be the first to share your thoughts and support this independent Indian creator."
          actionLabel="Write First Review"
          onAction={handleOpenWrite}
        />
      )}

      {/* WRITE A REVIEW BOTTOM SHEET / MODAL */}
      <BottomSheet
        isOpen={isWriteOpen}
        onClose={() => setIsWriteOpen(false)}
        title="Write a Customer Review"
      >
        <form onSubmit={handleSubmitReview} className="space-y-4 py-1">
          {/* Rating input */}
          <div className="space-y-1.5 text-center sm:text-left">
            <label className="block text-caption font-semibold text-text-primary">
              Your Overall Rating
            </label>
            <div className="inline-flex items-center justify-center p-2 rounded-xl bg-surface-soft border border-border/60">
              <Rating
                value={formRating}
                interactive
                size="lg"
                onChange={setFormRating}
              />
            </div>
          </div>

          {user && (
            <div className="flex items-center gap-3 p-3 rounded-xl bg-surface-soft border border-border/60">
              <UserAvatar user={user} size="md" className="bg-primary text-white rounded-full" />
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-1.5">
                  <span className="text-body-sm font-semibold text-text-primary truncate">
                    {user.name}
                  </span>
                  <Badge variant="success" size="sm">
                    Signed in
                  </Badge>
                </div>
                <p className="text-[11px] text-text-muted truncate">{user.email}</p>
              </div>
            </div>
          )}

          <Input
            label="Your Name *"
            placeholder="e.g. Aditi Sharma"
            value={formName}
            onChange={(e) => {
              setFormName(e.target.value);
              if (formErrors.name) setFormErrors((prev) => ({ ...prev, name: "" }));
            }}
            error={formErrors.name}
            autoComplete="name"
          />

          <Input
            label="Review Headline *"
            placeholder="e.g. Gorgeous craftsmanship, looks amazing in person"
            value={formTitle}
            onChange={(e) => {
              setFormTitle(e.target.value);
              if (formErrors.title) setFormErrors((prev) => ({ ...prev, title: "" }));
            }}
            error={formErrors.title}
          />

          <div className="space-y-1.5">
            <label
              htmlFor="review-comment"
              className="block text-caption font-semibold text-text-primary"
            >
              Your Review *
            </label>
            <textarea
              id="review-comment"
              rows={4}
              placeholder="Tell others about the texture, finish, packaging, and how this handcrafted piece looks in your home..."
              value={formComment}
              aria-invalid={!!formErrors.comment}
              aria-describedby={formErrors.comment ? "review-comment-error" : undefined}
              onChange={(e) => {
                setFormComment(e.target.value);
                if (formErrors.comment) setFormErrors((prev) => ({ ...prev, comment: "" }));
              }}
              className="w-full p-3 bg-surface rounded-xl border border-border text-body-sm focus:border-primary focus:ring-1 focus:ring-primary focus:outline-none transition-colors placeholder:text-text-muted"
            />
            {formErrors.comment && (
              <p
                id="review-comment-error"
                role="alert"
                className="text-caption text-status-error font-medium"
              >
                {formErrors.comment}
              </p>
            )}
          </div>

          <div className="p-3 rounded-xl bg-surface-soft border border-border/70 flex items-center gap-2 text-caption text-text-secondary">
            <ShieldCheck className="w-4 h-4 text-status-success shrink-0" />
            <span>
              Your honest feedback directly supports independent creators and helps fellow patrons.
            </span>
          </div>

          <div className="flex gap-3 pt-2">
            <Button
              type="button"
              variant="outline"
              size="md"
              fullWidth
              onClick={() => setIsWriteOpen(false)}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              variant="primary"
              size="md"
              fullWidth
              isLoading={isSubmitting}
            >
              Submit Review
            </Button>
          </div>
        </form>
      </BottomSheet>

      {/* SIGN IN REQUIRED BOTTOM SHEET */}
      <BottomSheet
        isOpen={isLoginModalOpen}
        onClose={() => setIsLoginModalOpen(false)}
        title="Sign in to Review"
      >
        <div className="space-y-5 py-2 text-center sm:text-left">
          <div className="flex items-center gap-3 p-3.5 rounded-2xl bg-primary-subtle text-text-primary">
            <UserCheck className="w-8 h-8 text-primary shrink-0" />
            <div className="text-left">
              <h4 className="text-body-sm font-semibold text-text-primary">
                Verified Creator Feedback
              </h4>
              <p className="text-caption text-text-secondary mt-0.5">
                Signing in with Google ensures genuine ratings from our community of craft patrons.
              </p>
            </div>
          </div>

          <div className="pt-2">
            <GoogleSignInButton
              onSuccess={async (signedInUser) => {
                if (!signedInUser) return;
                setIsLoginModalOpen(false);
                const res = await checkUserEligibility(signedInUser.id);
                if (res.canReview) {
                  setIneligibleNotice(null);
                  setFormName(signedInUser.name);
                  setIsWriteOpen(true);
                } else {
                  const message =
                    res.reason === "ALREADY_REVIEWED"
                      ? "You have already reviewed this product for your delivered order."
                      : "Only customers who received this product can review it.";
                  setIneligibleNotice(message);
                  showToast({
                    type: "info",
                    title: "Review restricted",
                    description: message,
                  });
                }
              }}
            />
          </div>

          <p className="text-center text-[12px] text-text-muted">
            It takes just 1 tap. No passwords or lengthy registration.
          </p>
        </div>
      </BottomSheet>
    </section>
  );
};

