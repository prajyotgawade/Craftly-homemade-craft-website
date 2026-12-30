/**
 * Address normalisation for shipments (Phase 8E) — pure and testable.
 *
 * Shiprocket rejects malformed addresses with verbose API errors, so every
 * address is cleaned up and checked here first, in one place:
 *   * phone   → digits only, Indian +91 dropped, exactly 10 digits,
 *   * pincode → 6 digits, never starting with 0,
 *   * text    → trimmed, inner whitespace collapsed, length-capped,
 *   * missing required fields → collected into one friendly error list.
 *
 * The result feeds BOTH the adhoc order payload and the serviceability
 * check, so what we validate is exactly what we send.
 */

import type { ShippingAddress } from "./types";

const MAX_NAME = 100;
const MAX_LINE = 200;
const MAX_CITY_STATE = 100;

export type AddressField =
  | "fullName"
  | "phone"
  | "addressLine1"
  | "city"
  | "state"
  | "pincode";

export interface NormalizedAddressResult {
  ok: boolean;
  address: ShippingAddress;
  errors: Partial<Record<AddressField, string>>;
}

function collapse(value: unknown): string {
  return typeof value === "string" ? value.replace(/\s+/g, " ").trim() : "";
}

/** Strips formatting from a phone: "+91 98765-43210" → "9876543210". */
export function normalizePhone(raw: unknown): string {
  let digits = collapse(raw).replace(/\D/g, "");
  // Drop a leading country code (91 or 0) only when 12/11 digits remain.
  if (digits.length === 12 && digits.startsWith("91")) digits = digits.slice(2);
  if (digits.length === 11 && digits.startsWith("0")) digits = digits.slice(1);
  return digits;
}

export function normalizePincode(raw: unknown): string {
  return collapse(raw).replace(/\D/g, "").slice(0, 6);
}

export function isValidPincode(pincode: string): boolean {
  return /^[1-9][0-9]{5}$/.test(pincode);
}

export function isValidPhone(phone: string): boolean {
  return /^[6-9][0-9]{9}$/.test(phone);
}

/**
 * Validates and normalises a raw address object (shape-agnostic: comes
 * from the order's `shipping_address` JSON snapshot).
 */
export function normalizeAddress(raw: Record<string, unknown>): NormalizedAddressResult {
  const errors: NormalizedAddressResult["errors"] = {};

  const fullName = collapse(raw.fullName ?? raw.name).slice(0, MAX_NAME);
  const phone = normalizePhone(raw.phone ?? raw.mobile ?? raw.alternativePhone);
  const addressLine1 = collapse(raw.addressLine1 ?? raw.addressLine)
    .slice(0, MAX_LINE);
  const addressLine2 = collapse(raw.addressLine2).slice(0, MAX_LINE) || undefined;
  const landmark = collapse(raw.landmark).slice(0, MAX_LINE) || undefined;
  const city = collapse(raw.city).slice(0, MAX_CITY_STATE);
  const state = collapse(raw.state).slice(0, MAX_CITY_STATE);
  const pincode = normalizePincode(raw.pincode ?? raw.pin ?? raw.zip);

  if (!fullName) errors.fullName = "Enter the recipient's name.";
  if (!isValidPhone(phone)) {
    errors.phone = "Enter a valid 10-digit Indian mobile number.";
  }
  if (!addressLine1) errors.addressLine1 = "Enter the street address.";
  if (!city) errors.city = "Enter the city.";
  if (!state) errors.state = "Enter the state.";
  if (!isValidPincode(pincode)) {
    errors.pincode = "Enter a valid 6-digit PIN code.";
  }

  return {
    ok: Object.keys(errors).length === 0,
    address: {
      fullName,
      phone,
      addressLine1,
      addressLine2,
      landmark,
      city,
      state,
      pincode,
    },
    errors,
  };
}

/** Human message for the first problem found (server action friendly error). */
export function firstAddressError(errors: NormalizedAddressResult["errors"]): string | null {
  const order: AddressField[] = [
    "fullName",
    "phone",
    "addressLine1",
    "city",
    "state",
    "pincode",
  ];
  for (const field of order) {
    if (errors[field]) return errors[field] as string;
  }
  return null;
}
