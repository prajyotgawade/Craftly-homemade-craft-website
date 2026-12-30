/**
 * Business identity used by legal pages, the footer and the cookie notice.
 *
 * Admin-configurable values (support email / WhatsApp) also live in
 * `store_settings` at runtime via `useStoreSettings()`; this file is the
 * canonical source for business name, registered address, GSTIN and support
 * fallbacks across SSR legal pages and the footer.
 */

export interface BusinessDetails {
  /** Registered legal entity name shown in the footer and policies. */
  legalName: string;
  /** Brand name shown to customers. */
  brandName: string;
  /** Registered business address (multi-line). */
  addressLines: string[];
  /** GSTIN — shown as "-" until GST registration is added. */
  gstin: string;
  /** Support contact — matches siteConfig.contact. */
  supportEmail: string;
  supportPhone: string;
  supportHours: string;
  /** Jurisdiction for dispute resolution wording in the policies. */
  jurisdictionCity: string;
}

export const businessDetails: BusinessDetails = {
  legalName: "Craftly",
  brandName: "Craftly",
  addressLines: [
    "Craftly",
    "Datta Mandir Road, Vakola Pipeline",
    "Santa Cruz East, Maharashtra 400055, India",
  ],
  gstin: "-",
  supportEmail: "gawadeprajot64@gmail.com",
  supportPhone: "+91 91670 59438",
  supportHours: "Mon–Sat, 10:00 AM – 7:00 PM IST",
  jurisdictionCity: "Mumbai",
};
