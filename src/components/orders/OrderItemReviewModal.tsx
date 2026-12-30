"use client";

import React, { useState, useEffect } from "react";
import { ShieldCheck } from "lucide-react";
import { OrderItem } from "@/types";
import { useAuth } from "@/context/AuthContext";
import { productRepository } from "@/lib/repositories/productRepository";
import { BottomSheet } from "@/components/ui/BottomSheet";
import { Rating } from "@/components/ui/Rating";
import { Input } from "@/components/ui/Input";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { UserAvatar } from "@/components/auth/UserAvatar";
import { useToast } from "@/components/ui/Toast";

export interface OrderItemReviewModalProps {
  isOpen: boolean;
  orderId: string;
  item: OrderItem | null;
  onClose: () => void;
  onReviewed: (productId: string) => void;
}

export const OrderItemReviewModal: React.FC<OrderItemReviewModalProps> = ({
  isOpen,
  orderId,
  item,
  onClose,
  onReviewed,
}) => {
  const { user } = useAuth();
  const { showToast } = useToast();

  const [rating, setRating] = useState(5);
  const [title, setTitle] = useState("");
  const [comment, setComment] = useState("");
  const [errors, setErrors] = useState<{ title?: string; comment?: string }>({});
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setRating(5);
      setTitle("");
      setComment("");
      setErrors({});
    }
  }, [isOpen, item?.productId]);

  if (!item || !user) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;

    const nextErrors: { title?: string; comment?: string } = {};
    if (!title.trim()) nextErrors.title = "Please enter a review headline.";
    if (!comment.trim() || comment.trim().length < 10) {
      nextErrors.comment = "Please write at least 10 characters about your craft.";
    }

    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      return;
    }

    setIsSubmitting(true);
    try {
      await productRepository.addReview({
        productId: item.productId,
        userId: user.id,
        orderId,
        rating,
        title: title.trim(),
        comment: comment.trim(),
        authorName: user.name,
      });

      showToast({
        type: "success",
        title: "Review published",
        description: `Thank you for reviewing ${item.title}!`,
      });
      onReviewed(item.productId);
      onClose();
    } catch (err: unknown) {
      const errorObj = err as Error;
      showToast({
        type: "error",
        title: "Could not publish review",
        description: errorObj.message || "Please try again.",
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <BottomSheet
      isOpen={isOpen}
      onClose={isSubmitting ? () => {} : onClose}
      title={`Review ${item.title}`}
    >
      <form onSubmit={handleSubmit} noValidate className="space-y-4 py-1">
        <div className="flex items-center gap-3 p-3 rounded-xl bg-surface-soft border border-border/60">
          <UserAvatar user={user} size="md" className="bg-primary text-white rounded-full" />
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-1.5">
              <span className="text-body-sm font-semibold text-text-primary truncate">
                {user.name}
              </span>
              <Badge variant="success" size="sm">
                Verified Buyer
              </Badge>
            </div>
            <p className="text-[11px] text-text-muted truncate">{user.email}</p>
          </div>
        </div>

        <div className="space-y-1.5">
          <span className="block text-caption font-semibold text-text-primary">
            Your Rating
          </span>
          <div className="inline-flex p-2 rounded-xl bg-surface-soft border border-border/60">
            <Rating value={rating} interactive size="lg" onChange={setRating} />
          </div>
        </div>

        <Input
          id="order-review-title"
          label="Review Headline *"
          placeholder="e.g. Gorgeous craftsmanship"
          value={title}
          onChange={(e) => {
            setTitle(e.target.value);
            if (errors.title) setErrors((prev) => ({ ...prev, title: undefined }));
          }}
          error={errors.title}
        />

        <div className="space-y-1.5">
          <label
            htmlFor="order-review-comment"
            className="block text-caption font-semibold text-text-primary"
          >
            Your Review *
          </label>
          <textarea
            id="order-review-comment"
            rows={4}
            placeholder="Share your thoughts on quality, finish, and packaging..."
            value={comment}
            aria-invalid={!!errors.comment}
            aria-describedby={errors.comment ? "order-review-comment-error" : undefined}
            onChange={(e) => {
              setComment(e.target.value);
              if (errors.comment) setErrors((prev) => ({ ...prev, comment: undefined }));
            }}
            className="w-full p-3 bg-surface rounded-xl border border-border text-body-sm focus:border-primary focus:ring-1 focus:ring-primary focus:outline-none transition-colors placeholder:text-text-muted"
          />
          {errors.comment && (
            <p
              id="order-review-comment-error"
              role="alert"
              className="text-caption text-status-error font-medium"
            >
              {errors.comment}
            </p>
          )}
        </div>

        <div className="p-3 rounded-xl bg-surface-soft border border-border/70 flex items-center gap-2 text-caption text-text-secondary">
          <ShieldCheck className="w-4 h-4 text-status-success shrink-0" />
          <span>Posted as a verified purchase for this order.</span>
        </div>

        <div className="flex gap-3 pt-2">
          <Button
            type="button"
            variant="outline"
            size="md"
            fullWidth
            onClick={onClose}
            disabled={isSubmitting}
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
  );
};
