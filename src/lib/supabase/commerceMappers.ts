import type {
  Address,
  Notification,
  Order,
  OrderItem,
  OrderStatus,
  OrderStatusHistoryEntry,
  OrderTracking,
  PaymentMethod,
  PaymentStatus,
  PayoutStatus,
} from "@/types";
import type {
  CustomerOrderItemRow,
  CustomerOrderRow,
  NotificationRow,
  OrderHistoryRow,
  OrderItemRow,
  OrderRow,
  PayoutRow,
  PublicOrderHistoryRow,
  SellerOrderItemRow,
  SellerOrderRow,
} from "@/types/database";

type AnyOrderRow = OrderRow | CustomerOrderRow | SellerOrderRow;
type AnyItemRow = OrderItemRow | CustomerOrderItemRow | SellerOrderItemRow;
type AnyHistoryRow = OrderHistoryRow | PublicOrderHistoryRow;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function mapAddressRow(row: {
  id: string;
  user_id: string;
  full_name: string;
  phone: string;
  alternative_phone: string | null;
  pincode: string;
  address_line1: string;
  address_line2: string | null;
  landmark: string | null;
  city: string;
  state: string;
  type: "home" | "work" | "other";
  is_default: boolean;
}): Address {
  return {
    id: row.id,
    userId: row.user_id,
    fullName: row.full_name,
    phone: row.phone,
    alternativePhone: row.alternative_phone ?? undefined,
    pincode: row.pincode,
    addressLine1: row.address_line1,
    addressLine2: row.address_line2 ?? undefined,
    landmark: row.landmark ?? undefined,
    city: row.city,
    state: row.state,
    type: row.type,
    isDefault: row.is_default,
  };
}

export function parseShippingAddress(value: unknown, userId: string): Address {
  const fallback: Address = {
    id: "snapshot",
    userId,
    fullName: "",
    phone: "",
    pincode: "",
    addressLine1: "",
    city: "",
    state: "",
    type: "home",
    isDefault: false,
  };
  if (!isRecord(value)) return fallback;

  const type = value.type === "work" || value.type === "other" ? value.type : "home";
  const read = (key: string): string =>
    typeof value[key] === "string" ? (value[key] as string) : "";

  return {
    id: read("id") || "snapshot",
    userId: read("userId") || userId,
    fullName: read("fullName"),
    phone: read("phone"),
    alternativePhone: read("alternativePhone") || undefined,
    pincode: read("pincode"),
    addressLine1: read("addressLine1"),
    addressLine2: read("addressLine2") || undefined,
    landmark: read("landmark") || undefined,
    city: read("city"),
    state: read("state"),
    type,
    isDefault: value.isDefault === true,
  };
}

function parseTracking(value: unknown): OrderTracking {
  if (!isRecord(value)) return {};
  const tracking: OrderTracking = {};
  if (typeof value.courier === "string") tracking.courier = value.courier;
  if (typeof value.trackingId === "string") tracking.trackingId = value.trackingId;
  if (typeof value.trackingUrl === "string") tracking.trackingUrl = value.trackingUrl;
  if (typeof value.estimatedDelivery === "string") {
    tracking.estimatedDelivery = value.estimatedDelivery;
  }
  if (Array.isArray(value.steps)) {
    tracking.steps = value.steps as OrderTracking["steps"];
  }
  return tracking;
}

export function mapOrderItemRow(row: AnyItemRow): OrderItem {
  const commission = "platform_commission" in row ? row.platform_commission : 0;
  const earning = "seller_earning" in row ? row.seller_earning : 0;
  const commissionRate = "commission_rate" in row ? row.commission_rate : 0;
  const payoutStatus: PayoutStatus =
    "payout_status" in row ? row.payout_status : "pending";

  return {
    id: row.id,
    productId: row.product_id,
    sellerId: row.seller_id,
    sellerName: row.seller_name,
    title: row.title,
    image: row.image,
    unitPrice: row.unit_price,
    mrp: row.mrp,
    quantity: row.quantity,
    itemTotal: row.item_total,
    commissionRate: Number(commissionRate),
    platformCommission: commission,
    sellerEarning: earning,
    payoutStatus,
  };
}

export function mapOrderHistoryRow(row: AnyHistoryRow): OrderStatusHistoryEntry {
  return {
    status: row.status,
    timestamp: row.created_at,
    ...(row.note ? { note: row.note } : {}),
  };
}

export function mapOrderRow(
  row: AnyOrderRow,
  itemRows: AnyItemRow[],
  historyRows: AnyHistoryRow[]
): Order {
  const items = itemRows
    .filter((item) => item.order_id === row.id)
    .map(mapOrderItemRow)
    .sort((a, b) => a.id.localeCompare(b.id));

  const statusHistory = historyRows
    .filter((entry) => entry.order_id === row.id)
    .map(mapOrderHistoryRow)
    .sort(
      (a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime()
    );

  const commissionRate =
    "commission_rate" in row ? Number(row.commission_rate) : 0;
  const commissionAmount =
    "commission_amount" in row ? row.commission_amount : 0;
  const sellerEarning = "seller_earning" in row ? row.seller_earning : 0;

  return {
    id: row.id,
    orderNumber: row.order_number,
    userId: row.user_id,
    customerName: row.customer_name,
    customerEmail: row.customer_email,
    customerPhone: row.customer_phone,
    shippingAddress: parseShippingAddress(row.shipping_address, row.user_id),
    items,
    itemsTotal: row.items_total,
    discount: row.discount,
    deliveryFee: row.delivery_fee,
    platformFee: row.platform_fee,
    totalPayable: row.total_payable,
    commissionRate,
    commissionAmount,
    sellerEarning,
    payoutStatus: row.payout_status,
    paymentMethod: row.payment_method as PaymentMethod,
    paymentStatus: row.payment_status as PaymentStatus,
    paymentReference: row.payment_reference ?? undefined,
    orderStatus: row.order_status as OrderStatus,
    statusHistory,
    tracking: parseTracking(row.tracking),
    cancellationReason: row.cancellation_reason ?? undefined,
    idempotencyKey:
      "idempotency_key" in row ? row.idempotency_key : undefined,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function mapNotificationRow(row: NotificationRow): Notification {
  return {
    id: row.id,
    userId: row.user_id,
    type: row.type,
    title: row.title,
    message: row.message,
    orderId: row.order_id ?? undefined,
    isRead: row.is_read,
    createdAt: row.created_at,
  };
}

export function mapPayoutRow(row: PayoutRow, sellerName = ""): {
  id: string;
  sellerId: string;
  sellerName: string;
  amount: number;
  orderIds: string[];
  reference: string;
  paidAt: string;
  createdAt: string;
} {
  return {
    id: row.id,
    sellerId: row.seller_id,
    sellerName,
    amount: row.amount,
    orderIds: row.order_ids ?? [],
    reference: row.reference,
    paidAt: row.paid_at,
    createdAt: row.created_at,
  };
}

/** Errors raised by the database engine carry stable codes in `message`. */
export function databaseErrorCode(error: { message?: string } | null): string {
  const message = error?.message || "";
  const known = [
    "AUTH_REQUIRED",
    "EMPTY_CART",
    "TOO_MANY_ITEMS",
    "DUPLICATE_PRODUCT",
    "INVALID_ITEM",
    "INVALID_QUANTITY",
    "PRODUCT_NOT_FOUND",
    "OUT_OF_STOCK",
    "PRICE_CHANGED",
    "ADDRESS_NOT_FOUND",
    "STORE_NOT_CONFIGURED",
    "ORDER_NOT_FOUND",
    "INVALID_TRANSITION",
    "FORBIDDEN",
    "TRACKING_REQUIRED",
    "PAYMENT_REFERENCE_REQUIRED",
    "ALREADY_PROCESSED",
    "INVALID_UTR",
    "RATE_LIMITED",
    "PAYOUT_NOT_ELIGIBLE",
    "NO_PAYOUT_AMOUNT",
    "NO_ORDERS_SELECTED",
    "REFERENCE_REQUIRED",
    "PAID_AT_REQUIRED",
    "INVALID_PAYMENT_METHOD",
    "REFUND_NOT_ALLOWED",
    "MAX_ADDRESSES",
    "DEFAULT_ADDRESS_REQUIRED",
  ];
  return known.find((code) => message.includes(code)) || "";
}

/** Converts a checkout-engine error into an actionable customer message. */
export function orderEngineMessage(error: { message?: string } | null): string {
  const code = databaseErrorCode(error);
  switch (code) {
    case "EMPTY_CART":
      return "Your cart is empty.";
    case "OUT_OF_STOCK":
      return "Some items in your bag are out of stock or exceed available quantity.";
    case "PRICE_CHANGED":
      return "Product prices changed since you added them to your bag.";
    case "PRODUCT_NOT_FOUND":
      return "One of the items in your bag is no longer available.";
    case "ADDRESS_NOT_FOUND":
      return "Select a saved delivery address.";
    case "RATE_LIMITED":
      return "Too many attempts. Please wait a few minutes and try again.";
    case "INVALID_UTR":
      return "UTR / reference number must be exactly 12 digits.";
    case "FORBIDDEN":
      return "You do not have permission to do that.";
    case "INVALID_TRANSITION":
      return "That status change is not allowed from the order's current state.";
    case "PAYMENT_REFERENCE_REQUIRED":
      return "Enter the payment reference before confirming.";
    case "TRACKING_REQUIRED":
      return "Select a courier and enter a tracking ID.";
    case "PAYOUT_NOT_ELIGIBLE":
      return "One or more selected orders are still in their payout hold period.";
    case "NO_PAYOUT_AMOUNT":
      return "There is no unpaid eligible amount for this seller.";
    case "REFUND_NOT_ALLOWED":
      return "This order is not eligible for a refund.";
    default:
      // Never surface raw database errors. Unknown text from Postgres or
      // PostgREST goes to the structured server log instead (see
      // logServerError in commerceActions); the customer sees a generic
      // message.
      return "Something went wrong. Please try again.";
  }
}
