import { privacyDocument } from "@/content/legal/privacy";
import { LegalPage, legalMetadata } from "@/components/legal/LegalPage";

export const metadata = legalMetadata(privacyDocument);

export default function PrivacyPage() {
  return (
    <LegalPage document={privacyDocument} backHref="/account" backLabel="Back to Account" />
  );
}
