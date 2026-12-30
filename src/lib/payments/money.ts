/**
 * Money helpers for gateway integrations.
 *
 * `orders.total_payable` is stored in whole rupees (integer). Razorpay works
 * in paise and Cashfree in rupees with two decimals, so every conversion that
 * reaches a gateway must be explicit and rounding-safe.
 */

/** Whole rupees (e.g. 1299) -> paise (e.g. 129900). */
export function rupeesToPaise(rupees: number): number {
  if (typeof rupees !== "number" || !Number.isFinite(rupees)) {
    throw new Error("INVALID_AMOUNT");
  }
  // Math.round absorbs binary floating point drift (199.99 * 100 === 19998.999...).
  const paise = Math.round(rupees * 100);
  if (paise <= 0) throw new Error("INVALID_AMOUNT");
  return paise;
}

/** Paise (e.g. 129900) -> Cashfree's major-unit number (e.g. 1299). */
export function paiseToRupees(paise: number): number {
  if (typeof paise !== "number" || !Number.isFinite(paise) || paise <= 0) {
    throw new Error("INVALID_AMOUNT");
  }
  return Math.round(paise) / 100;
}

/** Cashfree reports amounts like `500.00`; normalise to integer paise. */
export function majorAmountToPaise(amount: number): number {
  if (typeof amount !== "number" || !Number.isFinite(amount)) {
    throw new Error("INVALID_AMOUNT");
  }
  return Math.round(amount * 100);
}
