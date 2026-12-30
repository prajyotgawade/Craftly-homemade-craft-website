/**
 * Craftly Core Domain Types
 * Designed for immediate artisan friends catalog, scalable to multi-seller marketplace.
 */

export type Role = "customer" | "seller" | "admin";

/**
 * One catalog image as stored in the database (migration 005).
 * `fileId` is the ImageKit asset id used for safe server-side deletes; it is
 * null for local placeholders and rows created before Phase 8C.
 */
export interface ImageAsset {
  url: string;
  fileId?: string | null;
  /** Optional accessibility text; the UI falls back to the product title. */
  alt?: string | null;
}

export interface User {
  id: string;
  email: string;
  name: string;
  phone?: string;
  avatarUrl?: string;
  role: Role;
  createdAt: string;
  /** Supabase seller row UUID. Present only for DB-backed seller accounts. */
  sellerId?: string;
  /** Public seller display name, used by the admin shell. */
  sellerName?: string;
}

export interface Seller {
  id: string;
  storeName: string;
  slug: string;
  artisanName: string;
  bio: string;
  avatarUrl?: string;
  city: string;
  state: string;
  payoutUpiId?: string;
  payoutBankDetails?: {
    accountNumber: string;
    ifscCode: string;
    beneficiaryName: string;
  };
  rating: number;
  totalSalesCount: number;
  isVerified: boolean;
  joinedAt: string;
}

export interface Category {
  id: string;
  name: string;
  slug: string;
  description?: string;
  iconName?: string;
  imageUrl?: string;
  /** ImageKit file id for the uploaded category image, when present. */
  imageFileId?: string | null;
  displayOrder: number;
  isActive: boolean;
  isPopular?: boolean;
  colorTheme?: string;
}

export interface Product {
  id: string;
  sellerId: string;
  sellerName: string;
  title: string;
  slug: string;
  description: string;
  category: string; // Category name for display
  categoryId: string;
  categorySlug: string;
  price: number; // Selling price in INR
  mrp: number; // Maximum Retail Price (original price)
  discountPercent?: number; // Pre-computed or calculated discount percentage
  images: ImageAsset[]; // First image is the cover; motif keys in mock mode
  stock: number; // Stock count
  stockQuantity?: number;
  inStock: boolean;
  isNew?: boolean;
  isBestseller?: boolean;
  isFeatured?: boolean;
  isActive?: boolean; // Admin activation; defaults to true
  isArchived?: boolean; // Soft-delete marker
  lowStockThreshold?: number; // Defaults to 3 in the admin panel
  archivedAt?: string;
  tags: string[];
  rating: number;
  reviewCount: number;
  artisanStory?: string;
  materials?: string[];
  dimensions?: string;
  highlights?: string[];
  specifications?: { label: string; value: string }[];
  shippingNote?: string;
  returnNote?: string;
  /** Shipping profile (migration 007) — used for courier rates. */
  weightGrams?: number;
  lengthCm?: number;
  widthCm?: number;
  heightCm?: number;
  createdAt: string;
  updatedAt?: string;
}

export type ProductSortOption =
  | "relevance"
  | "price_asc"
  | "price_desc"
  | "rating"
  | "newest";

export interface ProductFilterParams {
  category?: string; // category slug
  sort?: ProductSortOption;
  minPrice?: number;
  maxPrice?: number;
  minRating?: number;
  query?: string;
  page?: number;
  limit?: number;
  isNew?: boolean;
  isBestseller?: boolean;
}

export interface PaginatedProducts {
  products: Product[];
  total: number;
  page: number;
  limit: number;
  hasMore: boolean;
}

export interface BannerSlide {
  id: string;
  badge?: string;
  title: string;
  subtitle: string;
  ctaText: string;
  ctaLink: string;
  bgGradient: string;
  patternType: "floral" | "dots" | "waves";
  imageUrl?: string;
  /** ImageKit file id for the uploaded banner image, when present. */
  imageFileId?: string | null;
  isActive?: boolean;
  displayOrder?: number;
}

export interface Review {
  id: string;
  productId: string;
  orderId?: string;
  userId: string;
  userName: string;
  userAvatarUrl?: string;
  rating: number; // 1 to 5
  title: string;
  comment: string;
  verifiedPurchase: boolean;
  isHidden?: boolean;
  hiddenAt?: string;
  createdAt: string;
}

export interface ReviewSummary {
  average: number;
  total: number;
  distribution: {
    1: number;
    2: number;
    3: number;
    4: number;
    5: number;
  };
}

export type ReviewSortOption = "recent" | "highest" | "lowest";

export interface CreateReviewInput {
  productId: string;
  userId?: string;
  orderId?: string;
  rating: number;
  title: string;
  comment: string;
  authorName: string;
}

export interface CartItem {
  id: string;
  productId: string;
  product: Product;
  quantity: number;
  selectedVariant?: string;
  unitPrice: number;
  totalPrice: number;
}

export interface CartSummary {
  itemCount: number;
  subtotal: number;
  totalMrp: number;
  totalSavings: number;
  deliveryFee: number;
  platformFee: number;
  totalPayable: number;
  isFreeDelivery: boolean;
  amountNeededForFreeDelivery: number;
}

export interface Address {
  id: string;
  userId: string;
  fullName: string;
  phone: string;
  alternativePhone?: string;
  pincode: string;
  addressLine1: string;
  addressLine2?: string;
  landmark?: string;
  city: string;
  state: string;
  type: "home" | "work" | "other";
  isDefault: boolean;
}

export type PaymentStatus =
  | "pending"
  | "verification"
  | "paid"
  | "failed"
  | "refund_pending"
  | "refunded";
export type PaymentMethod = "razorpay" | "cashfree" | "manual_upi" | "cod";
export type OrderStatus =
  | "pending_payment"
  | "payment_verification"
  | "confirmed"
  | "packed"
  | "shipped"
  | "out_for_delivery"
  | "delivered"
  | "cancelled";

export type PayoutStatus = "pending" | "paid";

export interface OrderItem {
  id: string;
  productId: string;
  sellerId: string;
  sellerName: string;
  title: string;
  image: string;
  unitPrice: number;
  mrp: number;
  quantity: number;
  itemTotal: number;
  commissionRate: number; // e.g. 0.10
  platformCommission: number; // round(itemTotal * commissionRate)
  sellerEarning: number; // itemTotal - platformCommission
  payoutStatus: PayoutStatus;
}

export interface OrderStatusHistoryEntry {
  status: OrderStatus;
  timestamp: string;
  note?: string;
}

export interface OrderTrackingStep {
  status: OrderStatus;
  title: string;
  description: string;
  timestamp: string;
  completed: boolean;
}

export interface OrderTracking {
  courier?: string;
  trackingId?: string;
  trackingUrl?: string;
  estimatedDelivery?: string;
  steps?: OrderTrackingStep[];
}

export interface Order {
  id: string;
  orderNumber: string; // User-facing ID e.g. CR-2026-8910
  userId: string;
  customerName?: string;
  customerEmail?: string;
  customerPhone?: string;
  shippingAddress: Address;
  items: OrderItem[];

  // Financial & marketplace breakdown
  itemsTotal: number; // Sum of (unitPrice * quantity) after product discounts
  discount: number; // Sum of ((mrp - unitPrice) * quantity)
  deliveryFee: number;
  platformFee: number;
  totalPayable: number;
  commissionRate: number; // From siteConfig (e.g. 0.10)
  commissionAmount: number; // round(itemsTotal * commissionRate)
  sellerEarning: number; // itemsTotal - commissionAmount
  payoutStatus: PayoutStatus;

  paymentMethod: PaymentMethod;
  paymentStatus: PaymentStatus;
  paymentReference?: string;
  orderStatus: OrderStatus;
  statusHistory: OrderStatusHistoryEntry[];

  tracking: OrderTracking;
  cancellationReason?: string;
  idempotencyKey?: string;
  createdAt: string;
  updatedAt?: string;
}

export type NotificationType =
  | "order_placed"
  | "payment_confirmed"
  | "payment_verification"
  | "order_packed"
  | "order_shipped"
  | "out_for_delivery"
  | "order_delivered"
  | "order_cancelled"
  | "refund_initiated";

export interface Notification {
  id: string;
  userId: string;
  type: NotificationType;
  title: string;
  message: string;
  orderId?: string;
  isRead: boolean;
  createdAt: string;
}

// Re-export admin types
export * from "./admin";

