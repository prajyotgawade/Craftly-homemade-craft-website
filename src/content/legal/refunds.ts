import type { LegalDocument } from "./types";
import { businessDetails } from "../business";

// Draft — review with a legal professional before launch.
export const refundDocument: LegalDocument = {
  slug: "refunds",
  title: "Refund & Cancellation Policy",
  description:
    "When orders can be cancelled, how replacements and refunds work, and how long refunds take.",
  updated: "Last updated: December 2026",
  intro: `Because every item on ${businessDetails.brandName} is handmade, our replacement and refund rules are built around transit damage and genuine defects rather than change-of-mind. This policy explains exactly what is covered and how to raise a request.`,
  sections: [
    {
      heading: "1. Cancellation before dispatch",
      paragraphs: [
        "You can cancel an order while it is still being prepared by the seller — before it is marked shipped. Go to Account > My Orders and choose Cancel; if payment was already made, a full refund is initiated to the original payment method.",
        "Once a parcel has been handed to the courier, the order can no longer be cancelled. You may refuse delivery at the door, in which case the parcel is returned to us and a refund is processed after it reaches the seller.",
      ],
    },
    {
      heading: "2. What is covered",
      paragraphs: ["Eligible for a replacement or refund within 7 days of delivery:"],
      bullets: [
        "Item arrived damaged in transit (breakage, crushing, water damage).",
        "Wrong item or wrong variant delivered.",
        "Manufacturing defect — the item is unusable as described.",
        "Missing parts for a set.",
      ],
    },
    {
      heading: "3. What is not covered",
      paragraphs: [
        "Handmade items naturally vary in colour, texture, size and finish — these variations are not defects. We also cannot accept returns for:",
      ],
      bullets: [
        "Damage caused after delivery (drops, misuse, exposure to water or heat).",
        "Natural ageing, fading or wear of materials.",
        "Change of mind, or if the item differs slightly from its photographs within normal handmade tolerance.",
        "Requests raised after the 7-day window.",
      ],
    },
    {
      heading: "4. How to raise a request",
      paragraphs: [
        "Open Account > My Orders, select the order and choose Raise a concern (or email " +
          businessDetails.supportEmail +
          " with your order number and photos). We acknowledge requests within 1 business day and decide within 3 business days of receiving the photos.",
      ],
    },
    {
      heading: "5. Refund method and timelines",
      paragraphs: [
        "Approved refunds are issued to the original payment method:",
      ],
      bullets: [
        "Razorpay / Cashfree card, UPI or netbanking: 5–7 business days after approval (bank-controlled).",
        "Manual UPI orders: 5–7 business days to the same UPI ID or bank account after approval.",
        "If the original method is unavailable, we will agree an alternative (bank transfer or UPI) with you.",
        "Shipping charges are refunded only when the fault is ours (wrong or damaged item).",
      ],
    },
    {
      heading: "6. Replacements",
      paragraphs: [
        "Where stock allows, we offer a like-for-like replacement first; it is shipped at our cost. If the replacement is out of stock, we refund in full.",
      ],
    },
    {
      heading: "7. Seller payouts and refunds",
      paragraphs: [
        "Refunds are adjusted against the seller's pending payout. This never affects your right to a refund.",
      ],
    },
    {
      heading: "8. Contact",
      paragraphs: [
        `Questions about a refund: ${businessDetails.supportEmail} or ${businessDetails.supportPhone} (${businessDetails.supportHours}).`,
      ],
    },
  ],
};
