import type { LegalDocument } from "./types";
import { businessDetails } from "../business";
import { siteConfig } from "@/config/site";

// Draft — review with a legal professional before launch.
export const contactDocument: LegalDocument = {
  slug: "contact",
  title: "Contact Us",
  description:
    "How to reach Craftly customer care for order help, returns, seller questions and data requests.",
  updated: "Last updated: December 2026",
  intro: `Real people answer every message. Pick the fastest channel below — we reply within one business day.`,
  sections: [
    {
      heading: "Customer care",
      paragraphs: [
        `Email: ${businessDetails.supportEmail}`,
        `Phone / WhatsApp: ${businessDetails.supportPhone}`,
        `Hours: ${businessDetails.supportHours}`,
        "For the fastest help, include your order number (it looks like CR-2026-0001).",
      ],
    },
    {
      heading: "What we can help with",
      paragraphs: ["Reach out to us for any of the following:"],
      bullets: [
        "Order status, dispatch delays and delivery issues.",
        "Damaged, wrong or missing items — replacements and refunds.",
        "Payment questions, including manual UPI order confirmation.",
        "Seller and product questions before you buy.",
        "Returns, cancellations and order edits.",
      ],
    },
    {
      heading: "Privacy and data requests",
      paragraphs: [
        `For a copy of your data, corrections, or account deletion, email ${businessDetails.supportEmail} with the subject "Data request". We respond within 30 days. You can also delete your account directly from Account > Account details.`,
      ],
    },
    {
      heading: "Sellers and partnerships",
      paragraphs: [
        `Artisans and studios who want to sell on ${businessDetails.brandName}, or brands interested in partnering, can write to ${businessDetails.supportEmail} with the subject "Seller application" — include a short introduction, your city, photos of your work and social links.`,
      ],
    },
    {
      heading: "Registered business address",
      paragraphs: [...businessDetails.addressLines],
    },
    {
      heading: "Response times",
      paragraphs: [
        "General queries: within 1 business day. Damaged-delivery claims: acknowledged within 1 business day, decided within 3 business days of receiving photographs. Payment failures: same day where possible.",
      ],
    },
    {
      heading: "Escalation",
      paragraphs: [
        `If you are not satisfied with a response, ask for an escalation to the founder at ${siteConfig.contact.email}. We aim to close escalated cases within 5 business days.`,
      ],
    },
  ],
};
