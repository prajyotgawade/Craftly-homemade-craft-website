import type { LegalDocument } from "./types";
import { businessDetails } from "../business";

// Draft — review with a legal professional before launch.
export const termsDocument: LegalDocument = {
  slug: "terms",
  title: "Terms of Service",
  description:
    "The terms that govern your use of Craftly, India's marketplace for handcrafted goods.",
  updated: "Last updated: December 2026",
  intro: `These Terms of Service ("Terms") govern your use of ${businessDetails.brandName} (the "Platform"), operated by ${businessDetails.legalName} ("we", "us", "our"). By placing an order or creating an account you agree to these Terms.`,
  sections: [
    {
      heading: "1. About the Platform",
      paragraphs: [
        `${businessDetails.brandName} is an online marketplace connecting independent artisans and craft studios across India with customers. Products are made and shipped by the sellers listed on each product page; we facilitate discovery, payments, order management and support.`,
      ],
    },
    {
      heading: "2. Accounts",
      paragraphs: [
        "You sign in with your Google account. You are responsible for the activity on your account and for keeping your access secure.",
        "You must be at least 18 years old, or have the consent of a parent or guardian, to place an order.",
      ],
    },
    {
      heading: "3. Orders and Pricing",
      paragraphs: [
        "All prices are in Indian Rupees (₹) and include GST where applicable, unless stated otherwise. Delivery charges are shown at checkout before you pay.",
        "A contract of sale is formed only when we confirm your order by email or in-app notification. We may decline or cancel an order if a product is out of stock, if payment fails, or if a pricing or listing error is identified.",
      ],
    },
    {
      heading: "4. Payments",
      paragraphs: [
        "We accept prepaid payments only: Razorpay, Cashfree and manual UPI transfer (pay, then submit your UTR reference for confirmation). Cash on Delivery is not offered at launch.",
        "Payment gateway fees and banking charges, if any, are borne by us unless stated at checkout.",
      ],
    },
    {
      heading: "5. Shipping and Delivery",
      paragraphs: [
        "Delivery timelines are estimates and depend on the seller's dispatch time and the courier. See our Shipping Policy for details.",
        "Risk in the products passes to you on delivery to your address or to a person you nominated.",
      ],
    },
    {
      heading: "6. Returns, Replacements and Refunds",
      paragraphs: [
        "Handmade items may have natural variations in colour, texture and finish; these are not defects. For damaged, defective or incorrect items, see our Refund & Cancellation Policy for eligibility, windows and the refund process.",
      ],
    },
    {
      heading: "7. Seller Obligations",
      paragraphs: [
        "Sellers must list accurate descriptions, honest images, realistic stock levels and ship within the stated handling time. Sellers retain responsibility for product quality, statutory labels and warranties.",
        "A platform commission (currently 10%, configurable) is deducted from each completed order before payout to the seller.",
      ],
    },
    {
      heading: "8. Prohibited Conduct",
      paragraphs: [
        "You may not misuse the Platform, including by attempting to interfere with its operation, scraping content, posting unlawful material, or manipulating reviews, ratings or payments.",
      ],
    },
    {
      heading: "9. Intellectual Property",
      paragraphs: [
        "The Platform's brand, design and code belong to us. Product designs and photographs belong to their respective sellers and may not be reproduced without permission.",
      ],
    },
    {
      heading: "10. Limitation of Liability",
      paragraphs: [
        "To the maximum extent permitted by law, our liability for any claim arising from an order is limited to the amount you paid for that order. Nothing in these Terms limits liability that cannot be limited under Indian law, including for fraud or personal injury caused by negligence.",
      ],
    },
    {
      heading: "11. Changes and Contact",
      paragraphs: [
        "We may update these Terms; the version published on this page with an updated date applies. Continuing to use the Platform after changes means you accept them.",
        `Questions? Email ${businessDetails.supportEmail} or call ${businessDetails.supportPhone} (${businessDetails.supportHours}).`,
      ],
    },
  ],
};
