import type { Address } from "../types";

export interface PhoneValidationResult {
  isValid: boolean;
  error?: string;
  cleanPhone?: string;
}

export interface PincodeValidationResult {
  isValid: boolean;
  error?: string;
  cleanPincode?: string;
}

export interface AddressFormInput {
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

export interface AddressFormValidationResult {
  isValid: boolean;
  errors: Partial<Record<keyof AddressFormInput, string>>;
}

/**
 * Validates an Indian 10-digit mobile number.
 * Accepts optional +91 or 0 prefix, spaces, and hyphens.
 * Must resolve to 10 digits starting with 6, 7, 8, or 9.
 */
export function validatePhone(phone: string): PhoneValidationResult {
  if (!phone || typeof phone !== "string") {
    return { isValid: false, error: "Phone number is required." };
  }

  // Strip spaces, dashes, parentheses
  let digits = phone.replace(/[\s\-()]/g, "");

  // Remove leading +91 or 91 if length is 12, or leading 0 if length is 11
  if (digits.startsWith("+91")) {
    digits = digits.substring(3);
  } else if (digits.startsWith("91") && digits.length === 12) {
    digits = digits.substring(2);
  } else if (digits.startsWith("0") && digits.length === 11) {
    digits = digits.substring(1);
  }

  if (digits.length !== 10) {
    return {
      isValid: false,
      error: "Please enter a valid 10-digit Indian mobile number.",
    };
  }

  if (!/^[6-9][0-9]{9}$/.test(digits)) {
    return {
      isValid: false,
      error: "Indian mobile numbers must start with 6, 7, 8, or 9.",
    };
  }

  return { isValid: true, cleanPhone: digits };
}

/**
 * Validates an Indian postal PIN code.
 * Must be exactly 6 digits, first digit between 1 and 9.
 */
export function validatePincode(pincode: string): PincodeValidationResult {
  if (!pincode || typeof pincode !== "string") {
    return { isValid: false, error: "PIN code is required." };
  }

  const clean = pincode.trim();

  if (!/^[1-9][0-9]{5}$/.test(clean)) {
    return {
      isValid: false,
      error: "Please enter a valid 6-digit PIN code (cannot start with 0).",
    };
  }

  return { isValid: true, cleanPincode: clean };
}

/**
 * Validates all fields of an address form input.
 */
export function validateAddressForm(input: AddressFormInput): AddressFormValidationResult {
  const errors: Partial<Record<keyof AddressFormInput, string>> = {};

  if (!input.fullName || input.fullName.trim().length < 2) {
    errors.fullName = "Please enter recipient's full name (at least 2 letters).";
  }

  const phoneRes = validatePhone(input.phone);
  if (!phoneRes.isValid) {
    errors.phone = phoneRes.error;
  }

  if (input.alternativePhone && input.alternativePhone.trim()) {
    const altPhoneRes = validatePhone(input.alternativePhone);
    if (!altPhoneRes.isValid) {
      errors.alternativePhone = "Alternative " + altPhoneRes.error?.toLowerCase();
    }
  }

  const pinRes = validatePincode(input.pincode);
  if (!pinRes.isValid) {
    errors.pincode = pinRes.error;
  }

  if (!input.addressLine1 || input.addressLine1.trim().length < 5) {
    errors.addressLine1 = "Please enter flat, house no., building or street (min 5 characters).";
  }

  if (!input.city || input.city.trim().length < 2) {
    errors.city = "Please enter city or district.";
  }

  if (!input.state || input.state.trim().length < 2) {
    errors.state = "Please select state or union territory.";
  }

  return {
    isValid: Object.keys(errors).length === 0,
    errors,
  };
}

/**
 * Auto-promotion logic when an address is deleted.
 * If the deleted address was default, the first remaining address is promoted to default.
 */
export function resolveDefaultAddressPromotion(
  addresses: Address[],
  deletedAddressId: string
): Address[] {
  const target = addresses.find((a) => a.id === deletedAddressId);
  const remaining = addresses.filter((a) => a.id !== deletedAddressId);

  if (!target || remaining.length === 0) {
    return remaining;
  }

  // If deleted address was default, make the first remaining address default
  if (target.isDefault) {
    return remaining.map((addr, idx) => ({
      ...addr,
      isDefault: idx === 0,
    }));
  }

  return remaining;
}

/**
 * Enforces single default address rule.
 */
export function resolveSetDefaultAddress(
  addresses: Address[],
  defaultAddressId: string
): Address[] {
  return addresses.map((addr) => ({
    ...addr,
    isDefault: addr.id === defaultAddressId,
  }));
}

/**
 * Ensures an updated address never leaves a user with zero default addresses
 * when at least one address exists, and clears prior defaults when promoted.
 */
export function resolveUpdateAddressDefaults(
  addresses: Address[],
  updatedId: string,
  updates: Partial<Address>
): Address[] {
  const existing = addresses.find((a) => a.id === updatedId);
  if (!existing) return addresses;

  const merged: Address = {
    ...existing,
    ...updates,
    id: existing.id,
    userId: existing.userId,
  };

  if (addresses.length === 1) {
    return [{ ...merged, isDefault: true }];
  }

  if (merged.isDefault) {
    return addresses.map((addr) =>
      addr.id === updatedId ? { ...merged, isDefault: true } : { ...addr, isDefault: false }
    );
  }

  // If the previously default address is unchecked, promote the first other address
  if (existing.isDefault && !merged.isDefault) {
    const firstOther = addresses.find((a) => a.id !== updatedId);
    return addresses.map((addr) => {
      if (addr.id === updatedId) return { ...merged, isDefault: false };
      return { ...addr, isDefault: firstOther ? addr.id === firstOther.id : false };
    });
  }

  return addresses.map((addr) => (addr.id === updatedId ? merged : addr));
}
