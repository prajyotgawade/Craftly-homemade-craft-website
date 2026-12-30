import type { OrderStatus } from "@/types";

/**
 * Checkout validation errors are thrown in both mock and Supabase modes so the
 * checkout UI can show its inline stock/price banner without an error-string
 * matching contest.
 */
export class CheckoutValidationError extends Error {
  code: "EMPTY_CART" | "OUT_OF_STOCK" | "PRICE_CHANGED" | "PRODUCT_NOT_FOUND" | "ADDRESS_NOT_FOUND";
  details?: string[];

  constructor(
    code: CheckoutValidationError["code"],
    message: string,
    details?: string[]
  ) {
    super(message);
    this.name = "CheckoutValidationError";
    this.code = code;
    this.details = details;
  }
}

export class InvalidOrderTransitionError extends Error {
  constructor(from: OrderStatus, to: OrderStatus) {
    super(`Cannot transition order from "${from}" to "${to}".`);
    this.name = "InvalidOrderTransitionError";
  }
}
