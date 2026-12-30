import { termsDocument } from "@/content/legal/terms";
import { LegalPage, legalMetadata } from "@/components/legal/LegalPage";

export const metadata = legalMetadata(termsDocument);

export default function TermsPage() {
  return <LegalPage document={termsDocument} backHref="/account" backLabel="Back to Account" />;
}
