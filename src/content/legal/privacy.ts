import type { LegalDocument } from "./types";
import { businessDetails } from "../business";

// Draft — review with a legal professional before launch.
export const privacyDocument: LegalDocument = {
  slug: "privacy",
  title: "Privacy Policy",
  description:
    "What personal data Craftly collects, why we collect it, how long we keep it, and how to ask for deletion.",
  updated: "Last updated: December 2026",
  intro: `This Privacy Policy explains how ${businessDetails.legalName} ("we", "us") collects, uses, shares and protects your personal data when you shop on ${businessDetails.brandName}. We follow the principles of India's Digital Personal Data Protection Act, 2023.`,
  sections: [
    {
      heading: "1. Data we collect",
      paragraphs: ["We collect only what we need to run the marketplace:"],
      bullets: [
        "Account: name, email address and profile photo from your Google account when you sign in.",
        "Contact details: delivery address(es) and phone number you add at checkout.",
        "Orders: items, amounts, payment method, payment reference (UTR) and delivery status. Full card or UPI credentials are never stored by us — they are handled by our payment gateways.",
        "Activity: reviews you write, wishlist items, notifications and support messages you send.",
        "Technical: basic request logs (IP address, browser, pages viewed) used for security and error diagnosis.",
      ],
    },
    {
      heading: "2. How we use your data",
      paragraphs: [
        "To process and deliver your orders, verify payments, send order and delivery updates, provide customer support, prevent fraud and abuse, and improve the storefront.",
        "We do not sell your personal data. We do not run advertising trackers or third-party analytics on this site.",
      ],
    },
    {
      heading: "3. Who processes your data",
      paragraphs: [
        "We use a small set of service providers, each bound by their own privacy terms:",
      ],
      bullets: [
        "Google (Sign-in) — authenticates your account and provides your name, email and avatar.",
        "Supabase — hosts our database and authentication service.",
        "Razorpay and Cashfree — process prepaid payments. They receive the amount, your name and contact details as required for payment and refunds.",
        "Shiprocket — our shipping partner; receives the recipient name, address and phone number to deliver your parcel.",
        "ImageKit — stores and delivers product images.",
        "Vercel — hosts the website and application.",
      ],
    },
    {
      heading: "4. Payment security",
      paragraphs: [
        "Payments are processed by RBI-regulated gateways over encrypted connections. We never see or store your full card number, CVV or UPI PIN. We keep the transaction reference (such as a UTR) needed to confirm and reconcile your payment.",
      ],
    },
    {
      heading: "5. How long we keep it",
      paragraphs: [
        "Account data: kept while your account is active, and deleted when you delete your account (see below).",
        "Order and payment records: retained for up to 8 years as required by Indian accounting and tax law, with your name and contact details anonymised after account deletion.",
        "Server logs: kept for up to 90 days.",
        "Marketing messages: only until you opt out (we currently send none beyond transactional notices).",
      ],
    },
    {
      heading: "6. Your rights",
      paragraphs: [
        "You can access and correct most of your data directly in Account > Account details. You can also:",
      ],
      bullets: [
        "Delete your account and personal data from Account > Account details > Delete my account (orders in progress must be completed first).",
        "Ask for a copy of the data we hold about you.",
        "Withdraw consent for optional processing at any time.",
        `To exercise any right, email ${businessDetails.supportEmail} — we respond within 30 days.`,
      ],
    },
    {
      heading: "7. Cookies and local storage",
      paragraphs: [
        "We use only essential storage: a session cookie to keep you signed in, and local storage for your cart, wishlist and preferences. There are no advertising or cross-site tracking cookies. See the notice shown on your first visit for a summary.",
      ],
    },
    {
      heading: "8. Children",
      paragraphs: [
        "The Platform is not directed at children under 18 and we do not knowingly collect their data.",
      ],
    },
    {
      heading: "9. Changes and contact",
      paragraphs: [
        "We will post any changes on this page with an updated date. Questions, requests or complaints about your data can be sent to:",
        `${businessDetails.legalName}, ${businessDetails.addressLines.slice(1).join(", ")}. Email: ${businessDetails.supportEmail}. Phone: ${businessDetails.supportPhone}.`,
      ],
    },
  ],
};
