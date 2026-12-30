import type { LegalDocument } from "./types";
import { businessDetails } from "../business";

// Draft — review with a legal professional before launch.
export const aboutDocument: LegalDocument = {
  slug: "about",
  title: "About Us",
  description:
    "Craftly is a marketplace for handcrafted goods made by independent Indian artisans — the story, how it works, and how we support makers.",
  updated: "Last updated: December 2026",
  intro: `${businessDetails.brandName} began with a simple observation: the most beautiful things in our homes were made by people we knew — friends who paint, potters, weavers, jewellers — and there was no good place to sell them online. So we built one.`,
  sections: [
    {
      heading: "What we are",
      paragraphs: [
        `${businessDetails.brandName} is an Indian marketplace for handcrafted goods: floral art, terracotta and ceramic pieces, crochet and knitwear, candles, jewellery and small gifts — each one made by an independent artisan or craft studio.`,
        "We handle the hard parts of selling online — storefront, payments, shipping, returns and support — so makers can spend their time making.",
      ],
    },
    {
      heading: "How it works",
      paragraphs: ["Three steps, every time:"],
      bullets: [
        "Makers list their work with honest photos, descriptions and stock levels.",
        "You order and pay online (prepaid only) through trusted Indian gateways.",
        "The maker packs it, our courier partner Shiprocket delivers it, and we stay accountable until it is in your hands.",
      ],
    },
    {
      heading: "Our promise to you",
      paragraphs: [
        "Every item is genuinely handmade, photographed as it is, and priced fairly. If something arrives damaged or wrong, our 7-day replacement and refund window has you covered.",
        "Your payments go through RBI-regulated gateways; we never see or store your card or UPI credentials.",
      ],
    },
    {
      heading: "Our promise to makers",
      paragraphs: [
        "Sellers keep 90% of every sale (a 10% platform commission covers payments, shipping coordination and support). Payouts are scheduled, transparent and visible in the seller dashboard.",
        `We are ${businessDetails.legalName}, located at ${businessDetails.addressLines.slice(1).join(", ")}${businessDetails.gstin && businessDetails.gstin !== "-" ? " (GSTIN " + businessDetails.gstin + ")" : ""}.`,
      ],
    },
    {
      heading: "Get in touch",
      paragraphs: [
        `Questions, feedback or maker applications: ${businessDetails.supportEmail} or ${businessDetails.supportPhone} (${businessDetails.supportHours}).`,
      ],
    },
  ],
};
