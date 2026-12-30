/**
 * Pre-flight evaluation of a gateway event.
 *
 * The SQL status engine (apply_gateway_payment) is authoritative and repeats
 * every rule below; this mirror exists so the server can reject junk before
 * paying for a round trip and so the rules are unit testable without a
 * database. If the two ever disagree, SQL wins.
 */

import type {
  GatewayOutcome,
  NormalizedGatewayEvent,
  PaymentAttemptStatus,
} from "./types";

const ATTEMPT_RANK: Record<PaymentAttemptStatus, number> = {
  created: 0,
  pending: 1,
  failed: 2,
  paid: 3,
  partially_refunded: 4,
  refunded: 5,
};

const OUTCOME_RANK: Record<GatewayOutcome, number> = {
  pending: 1,
  failed: 2,
  paid: 3,
  refunded: 5,
};

export interface EvaluateGatewayEventInput {
  /** Status currently stored on the payment attempt. */
  currentStatus: PaymentAttemptStatus;
  /** Amount stored on the attempt (paise), which came from the order row. */
  expectedAmountPaise: number;
  event: NormalizedGatewayEvent;
}

export interface GatewayEvaluation {
  apply: boolean;
  reason: string;
}

export function evaluateGatewayEvent(
  input: EvaluateGatewayEventInput
): GatewayEvaluation {
  const { currentStatus, expectedAmountPaise, event } = input;

  // A gateway reporting a different amount than the order is ignored outright.
  if (
    event.amountPaise !== null &&
    event.amountPaise !== expectedAmountPaise
  ) {
    return { apply: false, reason: "amount_mismatch" };
  }

  if (
    event.outcome === "refunded" &&
    currentStatus !== "paid" &&
    currentStatus !== "partially_refunded"
  ) {
    return { apply: false, reason: "refund_requires_paid" };
  }

  if (OUTCOME_RANK[event.outcome] <= ATTEMPT_RANK[currentStatus]) {
    return { apply: false, reason: "status_not_advanced" };
  }

  return { apply: true, reason: event.outcome };
}

/** Does this outcome change anything the customer can see? */
export function affectsOrderStatus(outcome: GatewayOutcome): boolean {
  return outcome === "paid" || outcome === "refunded";
}
