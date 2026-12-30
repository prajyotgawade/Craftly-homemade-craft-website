/**
 * Single entry point for all legal documents (Phase 8F).
 *
 * The Account page, footer and cookie notice all link through
 * `legalDocuments` / `getLegalDocument`, so adding a policy is one new
 * content file plus one route page.
 *
 * Draft — review with a legal professional before launch.
 */

import type { LegalDocument } from "./types";
import { termsDocument } from "./terms";
import { privacyDocument } from "./privacy";
import { refundDocument } from "./refunds";
import { shippingDocument } from "./shipping";
import { contactDocument } from "./contact";
import { aboutDocument } from "./about";

export type { LegalDocument, LegalSection } from "./types";

export const legalDocuments: LegalDocument[] = [
  aboutDocument,
  termsDocument,
  privacyDocument,
  refundDocument,
  shippingDocument,
  contactDocument,
];

export function getLegalDocument(slug: string): LegalDocument | undefined {
  return legalDocuments.find((doc) => doc.slug === slug);
}

/** Footer link rows: [label, href] — kept next to the documents so they stay in sync. */
export const legalLinks: Array<{ label: string; href: string }> = [
  { label: "About Us", href: "/about" },
  { label: "Terms of Service", href: "/terms" },
  { label: "Privacy Policy", href: "/privacy" },
  { label: "Refund & Cancellation", href: "/refunds" },
  { label: "Shipping Policy", href: "/shipping" },
  { label: "Contact Us", href: "/contact" },
];
