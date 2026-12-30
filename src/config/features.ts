/**
 * Craftly Feature Flags
 * Controls feature rollouts and toggles without requiring code changes.
 */

export interface FeatureFlags {
  enableWishlist: boolean;
  enableReviews: boolean;
  enableRatings: boolean;
  enableNotifications: boolean;
  enableSearchSuggestions: boolean;
  enableDesignSystemShowcase: boolean;
  enablePwaInstallPrompt: boolean;
  // Multi-seller marketplace readiness flag
  enableMultiSellerBadge: boolean;
  // Account & Orders mock flags
  enableMockOrders: boolean;
  enableDevOrderSimulator: boolean;
  maxSavedAddresses: number;
}

export const featureFlags: FeatureFlags = {
  enableWishlist: true,
  enableReviews: true,
  enableRatings: true,
  enableNotifications: true,
  enableSearchSuggestions: true,
  enableDesignSystemShowcase: process.env.NODE_ENV !== "production" || process.env.NEXT_PUBLIC_ENABLE_SHOWCASE === "true",
  enablePwaInstallPrompt: true,
  enableMultiSellerBadge: true,
  enableMockOrders: false,
  enableDevOrderSimulator: process.env.NODE_ENV !== "production",
  maxSavedAddresses: 5,
};

