/**
 * Shared shape for the editable legal documents (Phase 8F).
 *
 * Each document lives in its own file under src/content/legal/ and is
 * rendered by src/components/legal/LegalPage.tsx. Keep the copy plain and
 * specific — customers read these.
 *
 * Draft — review with a legal professional before launch.
 */

export interface LegalSection {
  heading: string;
  paragraphs: string[];
  /** Optional bullet list rendered under the paragraphs. */
  bullets?: string[];
}

export interface LegalDocument {
  slug: string;
  title: string;
  /** Short meta description for SEO. */
  description: string;
  /** Human-readable "last updated" label shown under the title. */
  updated: string;
  intro: string;
  sections: LegalSection[];
}
