import type { LegalDocument } from "./types";
import { businessDetails } from "../business";
import { siteConfig } from "@/config/site";

// Draft — review with a legal professional before launch.
export const shippingDocument: LegalDocument = {
  slug: "shipping",
  title: "Shipping Policy",
  description:
    "Craftly shipping timelines, fees across India, tracking and what happens on failed delivery.",
  updated: "Last updated: December 2026",
  intro: `Orders on ${businessDetails.brandName} are packed and dispatched by the individual seller and moved by our shipping partner, Shiprocket. This page covers fees, timelines and tracking.`,
  sections: [
    {
      heading: "1. Delivery charges",
      paragraphs: [
        `Flat ₹${siteConfig.shipping.flatDeliveryFee} on orders under ₹${siteConfig.shipping.freeDeliveryThreshold}; delivery is free above ₹${siteConfig.shipping.freeDeliveryThreshold}. The final charge is shown at checkout before payment.`,
      ],
    },
    {
      heading: "2. Handling and transit times",
      paragraphs: [
        `Sellers dispatch within 1–3 business days of a confirmed order. Typical delivery is ${siteConfig.shipping.estimatedDaysMin}–${siteConfig.shipping.estimatedDaysMax} business days after dispatch for most serviceable pincodes; remote locations may take longer.`,
        "Business days exclude Sundays and national public holidays. Made-to-order or heavy items may state a longer handling time on the product page — that timeline applies instead.",
      ],
    },
    {
      heading: "3. Where we deliver",
      paragraphs: [
        "We currently ship across India, including remote serviceable pincodes checked at checkout. If your pincode is not serviceable, we show that before you pay and will never charge you for an undeliverable order.",
      ],
    },
    {
      heading: "4. Tracking your order",
      paragraphs: [
        "Every dispatched order shows a live tracking link and courier updates inside Account > My Orders, and we notify you on dispatch and out-for-delivery. You can also use the tracking page with your order number.",
      ],
    },
    {
      heading: "5. Failed or refused delivery",
      paragraphs: [
        "If delivery fails because the address is wrong, unreachable, or the parcel is refused, the courier attempts re-delivery as per its policy. Persistent failures return the parcel to the seller; refunds (if any) follow the Refund & Cancellation Policy after the parcel is received back.",
      ],
    },
    {
      heading: "6. Damaged parcels",
      paragraphs: [
        "Please inspect the parcel at handover when possible. If an item arrives damaged, photograph the outer packaging and the item and contact us within " +
          siteConfig.shipping.returnWindowDays +
          " days — see the Refund & Cancellation Policy.",
      ],
    },
    {
      heading: "7. Contact",
      paragraphs: [
        `Shipping questions: ${businessDetails.supportEmail} or ${businessDetails.supportPhone} (${businessDetails.supportHours}).`,
      ],
    },
  ],
};
