/**
 * Payment Methods Configuration for Craftly.
 *
 * Current Business Model: Prepaid only.
 * Switch payment gateways or toggle Manual UPI via the `enabled` flags below.
 */

export type PaymentMethodId = "razorpay" | "cashfree" | "manual_upi" | "cod";

export interface PaymentMethodConfig {
  id: PaymentMethodId;
  name: string;
  description: string;
  enabled: boolean;
  isPrepaid: boolean;
}

export interface PaymentsConfig {
  defaultMethod: Exclude<PaymentMethodId, "cod"> | "cod";
  displayOrder: PaymentMethodId[];
  enabled: {
    razorpay: boolean;
    cashfree: boolean;
    manualUpi: boolean;
  };
  /**
   * Cash on Delivery (COD) is disabled in the current prepaid-only business policy.
   * TO ENABLE COD IN THE FUTURE:
   * 1. Change `cod.enabled` to `true` below (and set `methods.cod.enabled: true`).
   * 2. Optionally add `"cod"` to `displayOrder` and enable COD verification rules in checkout/admin.
   * 3. The COD option and order flow exist in code behind this flag and remain hidden while `false`.
   */
  cod: {
    enabled: boolean;
  };
  methods: {
    razorpay: PaymentMethodConfig;
    cashfree: PaymentMethodConfig;
    manualUpi: PaymentMethodConfig;
    cod: PaymentMethodConfig;
  };
  manualUpiDetails: {
    // Placeholder details — replace with real verified business UPI details in Phase 8
    upiId: string;
    payeeName: string;
    countdownSeconds: number;
    instructions: string;
  };
  /**
   * Seller payout split (Phase 8D).
   *
   * `manual` (default, and the only supported production mode today): the
   * admin Payouts page records payouts by hand, exactly as before.
   *
   * `razorpay_route`: opt-in Razorpay Route split. Requires KYC'd Route
   * accounts, a `razorpay_linked_account_id` per seller on the Sellers page,
   * live-mode keys, and Route availability in your account. It is never
   * auto-enabled and silently degrades to manual payouts when Route cannot
   * be used. No Cashfree split exists.
   */
  payouts: {
    mode: "manual" | "razorpay_route";
    /** Days to hold earnings before transferring (Route transfers only). */
    payoutHoldDays: number;
  };
}

const enabledFlags = {
  razorpay: true,
  cashfree: true,
  manualUpi: true,
};

// Keep COD disabled until business enables post-paid deliveries
const codEnabled = false;

export const paymentsConfig: PaymentsConfig = {
  defaultMethod: "razorpay",
  displayOrder: ["razorpay", "cashfree", "manual_upi", "cod"],
  enabled: enabledFlags,
  cod: {
    enabled: codEnabled,
  },
  methods: {
    razorpay: {
      id: "razorpay",
      name: "Razorpay",
      description: "UPI, Cards, Netbanking",
      enabled: enabledFlags.razorpay,
      isPrepaid: true,
    },
    cashfree: {
      id: "cashfree",
      name: "Cashfree",
      description: "UPI, Cards, Netbanking",
      enabled: enabledFlags.cashfree,
      isPrepaid: true,
    },
    manualUpi: {
      id: "manual_upi",
      name: "Pay by UPI (manual)",
      description: "Pay via any UPI app and enter the reference number",
      enabled: enabledFlags.manualUpi,
      isPrepaid: true,
    },
    // COD code path exists in full but stays hidden while cod.enabled === false
    cod: {
      id: "cod",
      name: "Cash on Delivery",
      description: "Pay in cash when your handcrafted parcel arrives",
      enabled: codEnabled,
      isPrepaid: false,
    },
  },
  manualUpiDetails: {
    // Placeholder details — will be replaced with real business UPI details in Phase 8
    upiId: "craftly@upi",
    payeeName: "Craftly",
    countdownSeconds: 15 * 60, // 15 minutes
    instructions:
      "Pay the exact amount in any UPI app, then enter your 12-digit UTR / reference number below.",
  },
  payouts: {
    // Keep "manual" until Razorpay Route KYC and test-mode verification are done.
    mode: "manual",
    payoutHoldDays: 0,
  },
};

export function getEnabledPaymentMethods(): PaymentMethodConfig[] {
  const byId: Record<PaymentMethodId, PaymentMethodConfig> = {
    razorpay: paymentsConfig.methods.razorpay,
    cashfree: paymentsConfig.methods.cashfree,
    manual_upi: paymentsConfig.methods.manualUpi,
    cod: paymentsConfig.methods.cod,
  };

  return paymentsConfig.displayOrder
    .map((id) => byId[id])
    .filter((method): method is PaymentMethodConfig => Boolean(method && method.enabled));
}

export function getDefaultPaymentMethod(): PaymentMethodId | null {
  const enabled = getEnabledPaymentMethods();
  if (enabled.length === 0) return null;
  if (enabled.length === 1) return enabled[0].id;
  const preferred = enabled.find((m) => m.id === paymentsConfig.defaultMethod);
  return preferred ? preferred.id : enabled[0].id;
}
