import { contactDocument } from "@/content/legal/contact";
import { LegalPage, legalMetadata } from "@/components/legal/LegalPage";

export const metadata = legalMetadata(contactDocument);

export default function ContactPage() {
  return (
    <LegalPage document={contactDocument} backHref="/account" backLabel="Back to Account" />
  );
}
