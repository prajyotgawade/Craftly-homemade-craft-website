import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import type { LegalDocument } from "@/content/legal";
import { businessDetails } from "@/content/business";

interface LegalPageProps {
  document: LegalDocument;
  /** Where the back link points (e.g. "/account"). */
  backHref: string;
  backLabel: string;
}

/** SEO metadata for any legal document. */
export function legalMetadata(document: LegalDocument): Metadata {
  return {
    title: document.title,
    description: document.description,
    robots: { index: true, follow: true },
  };
}

/**
 * Shared renderer for the six legal pages (Phase 8F). Content comes from
 * src/content/legal/* so copy edits never touch components.
 */
export function LegalPage({ document, backHref, backLabel }: LegalPageProps) {
  return (
    <article className="space-y-6 py-2 max-w-3xl">
      <Link
        href={backHref}
        className="inline-flex items-center gap-1.5 min-h-[44px] text-caption font-medium text-text-secondary hover:text-text-primary transition-colors"
      >
        <ArrowLeft className="w-4 h-4" aria-hidden="true" />
        <span>{backLabel}</span>
      </Link>

      <header className="space-y-1.5">
        <h1 className="text-display-sm font-bold text-text-primary">
          {document.title}
        </h1>
        <p className="text-caption text-text-muted">{document.updated}</p>
      </header>

      <div className="bg-surface rounded-3xl border border-border/80 shadow-soft-sm p-6 sm:p-8 space-y-7 text-body-sm text-text-secondary leading-relaxed">
        <p className="text-body text-text-primary">{document.intro}</p>

        {document.sections.map((section) => (
          <section key={section.heading} className="space-y-2.5">
            <h2 className="text-h4 font-bold text-text-primary">
              {section.heading}
            </h2>
            {section.paragraphs.map((paragraph, index) => (
              <p key={index}>{paragraph}</p>
            ))}
            {section.bullets && section.bullets.length > 0 && (
              <ul className="space-y-1.5 pl-5 list-disc marker:text-primary">
                {section.bullets.map((bullet, index) => (
                  <li key={index}>{bullet}</li>
                ))}
              </ul>
            )}
          </section>
        ))}

        <footer className="pt-4 border-t border-border/60 space-y-1 text-caption text-text-muted">
          <p>{businessDetails.legalName}</p>
          <p>{businessDetails.addressLines.slice(1).join(", ")}</p>
          {businessDetails.gstin ? <p>GSTIN: {businessDetails.gstin}</p> : null}
          <p>
            Support: {businessDetails.supportEmail} ·{" "}
            {businessDetails.supportPhone}
          </p>
        </footer>
      </div>
    </article>
  );
}
