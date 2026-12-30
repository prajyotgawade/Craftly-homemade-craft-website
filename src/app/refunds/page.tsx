import { refundDocument } from "@/content/legal/refunds";
import { LegalPage, legalMetadata } from "@/components/legal/LegalPage";

export const metadata = legalMetadata(refundDocument);

export default function RefundsPage() {
  return (
    <LegalPage document={refundDocument} backHref="/account" backLabel="Back to Account" />
  );
}
