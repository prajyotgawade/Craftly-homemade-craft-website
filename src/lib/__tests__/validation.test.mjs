import { test } from "node:test";
import assert from "node:assert/strict";
import {
  validatePhone,
  validatePincode,
  validateAddressForm,
  resolveDefaultAddressPromotion,
  resolveSetDefaultAddress,
  resolveUpdateAddressDefaults,
} from "../validation.ts";
import { lookupPincode } from "../../data/indianStates.ts";

test("validatePhone validates valid 10-digit Indian numbers across prefixes", () => {
  const validCases = [
    { input: "9876543210", expected: "9876543210" },
    { input: "+91 98765 43210", expected: "9876543210" },
    { input: "+91-8123456789", expected: "8123456789" },
    { input: "07001234567", expected: "7001234567" },
    { input: "916300123456", expected: "6300123456" },
  ];

  for (const { input, expected } of validCases) {
    const res = validatePhone(input);
    assert.equal(res.isValid, true, `Expected ${input} to be valid`);
    assert.equal(res.cleanPhone, expected);
  }
});

test("validatePhone rejects invalid numbers", () => {
  const invalidCases = [
    "5123456789", // starts with 5 (invalid in India)
    "12345", // too short
    "98765432101234", // too long
    "abcdefghij", // non-digits
    "", // empty
  ];

  for (const input of invalidCases) {
    const res = validatePhone(input);
    assert.equal(res.isValid, false, `Expected ${input} to be invalid`);
    assert.ok(res.error, "Expected error message");
  }
});

test("validatePincode enforces 6 digits and non-zero start", () => {
  assert.equal(validatePincode("560034").isValid, true);
  assert.equal(validatePincode("110001").isValid, true);
  assert.equal(validatePincode("400001").isValid, true);

  assert.equal(validatePincode("010001").isValid, false); // starts with 0
  assert.equal(validatePincode("56003").isValid, false); // 5 digits
  assert.equal(validatePincode("5600341").isValid, false); // 7 digits
  assert.equal(validatePincode("56003A").isValid, false); // alphanumeric
  assert.equal(validatePincode("").isValid, false);
});

test("lookupPincode correctly resolves Indian cities and states", () => {
  const blr = lookupPincode("560034");
  assert.ok(blr);
  assert.equal(blr.city, "Bengaluru");
  assert.equal(blr.state, "Karnataka");

  const del = lookupPincode("110001");
  assert.ok(del);
  assert.equal(del.city, "New Delhi");
  assert.equal(del.state, "Delhi");

  const goa = lookupPincode("403001");
  assert.ok(goa);
  assert.equal(goa.state, "Goa");

  assert.equal(lookupPincode("000000"), null);
});

test("validateAddressForm catches missing and invalid fields", () => {
  const invalidForm = {
    fullName: "A", // too short
    phone: "12345", // invalid
    pincode: "000123", // starts with 0
    addressLine1: "Hi", // too short
    city: "",
    state: "",
    type: "home",
    isDefault: false,
  };

  const res = validateAddressForm(invalidForm);
  assert.equal(res.isValid, false);
  assert.ok(res.errors.fullName);
  assert.ok(res.errors.phone);
  assert.ok(res.errors.pincode);
  assert.ok(res.errors.addressLine1);
  assert.ok(res.errors.city);
  assert.ok(res.errors.state);

  const validForm = {
    fullName: "Aditi Sharma",
    phone: "9876543210",
    pincode: "560034",
    addressLine1: "Flat 402, Green Glen Layout, Bellandur",
    city: "Bengaluru",
    state: "Karnataka",
    type: "home",
    isDefault: true,
  };

  const validRes = validateAddressForm(validForm);
  assert.equal(validRes.isValid, true);
  assert.equal(Object.keys(validRes.errors).length, 0);
});

test("resolveDefaultAddressPromotion auto-promotes first remaining address when default is deleted", () => {
  const addresses = [
    { id: "a1", userId: "u1", isDefault: true, fullName: "Addr 1" },
    { id: "a2", userId: "u1", isDefault: false, fullName: "Addr 2" },
    { id: "a3", userId: "u1", isDefault: false, fullName: "Addr 3" },
  ];

  // Delete the default address "a1"
  const afterDeleteA1 = resolveDefaultAddressPromotion(addresses, "a1");
  assert.equal(afterDeleteA1.length, 2);
  assert.equal(afterDeleteA1[0].id, "a2");
  assert.equal(afterDeleteA1[0].isDefault, true); // promoted!
  assert.equal(afterDeleteA1[1].id, "a3");
  assert.equal(afterDeleteA1[1].isDefault, false);

  // Delete non-default address "a2" from original list
  const afterDeleteA2 = resolveDefaultAddressPromotion(addresses, "a2");
  assert.equal(afterDeleteA2.length, 2);
  assert.equal(afterDeleteA2[0].id, "a1");
  assert.equal(afterDeleteA2[0].isDefault, true); // retains default!
  assert.equal(afterDeleteA2[1].id, "a3");
  assert.equal(afterDeleteA2[1].isDefault, false);
});

test("resolveSetDefaultAddress guarantees only one address is default", () => {
  const addresses = [
    { id: "a1", userId: "u1", isDefault: true },
    { id: "a2", userId: "u1", isDefault: false },
    { id: "a3", userId: "u1", isDefault: false },
  ];

  const updated = resolveSetDefaultAddress(addresses, "a3");
  assert.equal(updated.find((a) => a.id === "a1").isDefault, false);
  assert.equal(updated.find((a) => a.id === "a2").isDefault, false);
  assert.equal(updated.find((a) => a.id === "a3").isDefault, true);
});

test("resolveUpdateAddressDefaults keeps single address default and promotes next on uncheck", () => {
  // 1. Single address cannot be unmarked as default
  const single = [{ id: "a1", userId: "u1", isDefault: true, fullName: "Only" }];
  const singleUpdated = resolveUpdateAddressDefaults(single, "a1", { isDefault: false, fullName: "Updated" });
  assert.equal(singleUpdated[0].isDefault, true);
  assert.equal(singleUpdated[0].fullName, "Updated");

  // 2. Unchecking default on multi-address promotes another address
  const multi = [
    { id: "a1", userId: "u1", isDefault: true, fullName: "First" },
    { id: "a2", userId: "u1", isDefault: false, fullName: "Second" },
  ];
  const unchecked = resolveUpdateAddressDefaults(multi, "a1", { isDefault: false });
  assert.equal(unchecked.find((a) => a.id === "a1").isDefault, false);
  assert.equal(unchecked.find((a) => a.id === "a2").isDefault, true);

  // 3. Marking non-default as default clears previous default
  const promoted = resolveUpdateAddressDefaults(multi, "a2", { isDefault: true });
  assert.equal(promoted.find((a) => a.id === "a1").isDefault, false);
  assert.equal(promoted.find((a) => a.id === "a2").isDefault, true);
});

