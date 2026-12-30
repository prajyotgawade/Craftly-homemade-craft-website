import { aboutDocument } from "@/content/legal/about";
import { LegalPage, legalMetadata } from "@/components/legal/LegalPage";

export const metadata = legalMetadata(aboutDocument);

export default function AboutPage() {
  return (
    <LegalPage document={aboutDocument} backHref="/" backLabel="Back to Home" />
  );
}
