import { shippingDocument } from "@/content/legal/shipping";
import { LegalPage, legalMetadata } from "@/components/legal/LegalPage";

export const metadata = legalMetadata(shippingDocument);

export default function ShippingPolicyPage() {
  return (
    <LegalPage document={shippingDocument} backHref="/account" backLabel="Back to Account" />
  );
}
