import { Order, PaymentMethod } from "@/types";
import { paymentsConfig } from "@/config/payments";
import { orderRepository } from "@/lib/repositories/orderRepository";
import { validateUtr } from "@/lib/orderMath";

export interface InitiatePaymentResult {
  provider: PaymentMethod;
  orderId: string;
  orderNumber: string;
  amount: number;
  providerSessionId: string;
  upiUri?: string;
}

export type GatewayOutcome = "success" | "failure" | "cancel";

export interface PaymentOutcomeResult {
  order: Order;
  outcome: "paid" | "verification" | "failed" | "cancelled";
}

export interface PaymentProvider {
  id: PaymentMethod;
  isEnabled(): boolean;
  initiate(order: Order): Promise<InitiatePaymentResult>;
}

export interface PaymentService {
  initiatePayment(order: Order, method: PaymentMethod): Promise<InitiatePaymentResult>;
  completeGatewaySimulation(
    orderId: string,
    provider: "razorpay" | "cashfree",
    outcome: GatewayOutcome
  ): Promise<PaymentOutcomeResult>;
  submitManualUpiUtr(orderId: string, utr: string): Promise<PaymentOutcomeResult>;
  buildUpiDeepLink(order: Order): string;
}

export function buildUpiPaymentUri(order: Order): string {
  const { upiId, payeeName } = paymentsConfig.manualUpiDetails;
  const params = new URLSearchParams({
    pa: upiId,
    pn: payeeName,
    am: order.totalPayable.toFixed(2),
    cu: "INR",
    tn: `Craftly Order ${order.orderNumber}`,
  });
  return `upi://pay?${params.toString()}`;
}

/**
 * Razorpay mock provider (swap with Razorpay Checkout SDK in Phase 8).
 */
const razorpayProvider: PaymentProvider = {
  id: "razorpay",
  isEnabled: () => paymentsConfig.enabled.razorpay,
  async initiate(order) {
    await new Promise((resolve) => setTimeout(resolve, 200));
    return {
      provider: "razorpay",
      orderId: order.id,
      orderNumber: order.orderNumber,
      amount: order.totalPayable,
      providerSessionId: `rzp_order_mock_${Date.now()}`,
    };
  },
};

/**
 * Cashfree mock provider (swap with Cashfree Drop/JS SDK in Phase 8).
 */
const cashfreeProvider: PaymentProvider = {
  id: "cashfree",
  isEnabled: () => paymentsConfig.enabled.cashfree,
  async initiate(order) {
    await new Promise((resolve) => setTimeout(resolve, 200));
    return {
      provider: "cashfree",
      orderId: order.id,
      orderNumber: order.orderNumber,
      amount: order.totalPayable,
      providerSessionId: `cf_session_mock_${Date.now()}`,
    };
  },
};

/**
 * Manual UPI provider (QR + 12-digit UTR submission + Phase 7 admin verification).
 */
const manualUpiProvider: PaymentProvider = {
  id: "manual_upi",
  isEnabled: () => paymentsConfig.enabled.manualUpi,
  async initiate(order) {
    await new Promise((resolve) => setTimeout(resolve, 150));
    return {
      provider: "manual_upi",
      orderId: order.id,
      orderNumber: order.orderNumber,
      amount: order.totalPayable,
      providerSessionId: `upi_intent_${Date.now()}`,
      upiUri: buildUpiPaymentUri(order),
    };
  },
};

/**
 * Cash on Delivery provider — coded and ready, disabled behind `paymentsConfig.cod.enabled`.
 * To enable later: flip `cod.enabled` in src/config/payments.ts.
 */
const codProvider: PaymentProvider = {
  id: "cod",
  isEnabled: () => paymentsConfig.cod.enabled,
  async initiate(order) {
    if (!paymentsConfig.cod.enabled) {
      throw new Error("Cash on Delivery is currently disabled.");
    }
    return {
      provider: "cod",
      orderId: order.id,
      orderNumber: order.orderNumber,
      amount: order.totalPayable,
      providerSessionId: `cod_${Date.now()}`,
    };
  },
};

const providers: Record<PaymentMethod, PaymentProvider> = {
  razorpay: razorpayProvider,
  cashfree: cashfreeProvider,
  manual_upi: manualUpiProvider,
  cod: codProvider,
};

export class MockPaymentService implements PaymentService {
  buildUpiDeepLink(order: Order): string {
    return buildUpiPaymentUri(order);
  }

  async initiatePayment(order: Order, method: PaymentMethod): Promise<InitiatePaymentResult> {
    const provider = providers[method];
    if (!provider || !provider.isEnabled()) {
      throw new Error(`Payment method "${method}" is not enabled.`);
    }
    return provider.initiate(order);
  }

  async completeGatewaySimulation(
    orderId: string,
    provider: "razorpay" | "cashfree",
    outcome: GatewayOutcome
  ): Promise<PaymentOutcomeResult> {
    await new Promise((resolve) => setTimeout(resolve, 350));

    if (outcome === "success") {
      const prefix = provider === "razorpay" ? "pay_mock_rzp" : "cf_mock_pay";
      const order = await orderRepository.updatePaymentStatus(orderId, {
        paymentMethod: provider,
        paymentStatus: "paid",
        orderStatus: "confirmed",
        paymentReference: `${prefix}_${Date.now()}`,
      });
      return { order, outcome: "paid" };
    }

    if (outcome === "failure") {
      const order = await orderRepository.updatePaymentStatus(orderId, {
        paymentMethod: provider,
        paymentStatus: "failed",
        orderStatus: "pending_payment",
      });
      return { order, outcome: "failed" };
    }

    // Cancelled: keep order as pending_payment so user can retry or switch method
    const order = await orderRepository.updatePaymentStatus(orderId, {
      paymentMethod: provider,
      paymentStatus: "pending",
      orderStatus: "pending_payment",
    });
    return { order, outcome: "cancelled" };
  }

  async submitManualUpiUtr(orderId: string, utr: string): Promise<PaymentOutcomeResult> {
    const validation = validateUtr(utr);
    if (!validation.isValid || !validation.cleanUtr) {
      throw new Error(validation.error || "Invalid 12-digit UTR number.");
    }

    await new Promise((resolve) => setTimeout(resolve, 300));
    const order = await orderRepository.updatePaymentStatus(orderId, {
      paymentMethod: "manual_upi",
      paymentStatus: "verification",
      orderStatus: "payment_verification",
      paymentReference: validation.cleanUtr,
    });

    return { order, outcome: "verification" };
  }
}

export const paymentService: PaymentService = new MockPaymentService();
