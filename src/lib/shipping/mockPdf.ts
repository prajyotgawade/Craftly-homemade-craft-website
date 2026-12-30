/**
 * Minimal one-page PDF generator for MOCK shipping documents (Phase 8E).
 *
 * The mock ShippingService hands out `/api/shipping/mock-document?...`
 * URLs so the "Download label / manifest" buttons produce a real, openable
 * PDF in demo mode instead of a broken link. ASCII-only output keeps every
 * byte offset exact, which is what the xref table requires.
 *
 * Pure module: Node tests assert structure (`%PDF`, title, `%%EOF`).
 */

/** Escapes a string for a PDF literal string `(...)`. */
export function escapePdfText(text: string): string {
  return text
    .replace(/[\\()]/g, (match) => `\\${match}`)
    // eslint-disable-next-line no-control-regex -- stripping control chars
    .replace(/[^\x20-\x7E]/g, "?");
}

/**
 * Builds a valid minimal PDF containing `lines` (first line as heading).
 * Byte offsets in the xref table are exact because output is pure ASCII.
 */
export function buildMockPdf(lines: string[]): string {
  const contentLines = ["BT", "/F1 14 Tf", "18 TL", "50 790 Td"];
  lines.forEach((line, index) => {
    const font = index === 0 ? "/F1 16 Tf" : "/F1 11 Tf";
    if (index > 0) contentLines.push("T*");
    contentLines.push(font, `(${escapePdfText(line)}) Tj`);
  });
  contentLines.push("ET");
  const content = contentLines.join("\n");

  const objects: string[] = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] " +
      "/Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    `<< /Length ${content.length} >>\nstream\n${content}\nendstream`,
  ];

  let pdf = "%PDF-1.4\n";
  const offsets: number[] = [];
  objects.forEach((body, index) => {
    offsets.push(pdf.length);
    pdf += `${index + 1} 0 obj\n${body}\nendobj\n`;
  });

  const xrefOffset = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const offset of offsets) {
    pdf += `${String(offset).padStart(10, "0")} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\n`;
  pdf += `startxref\n${xrefOffset}\n%%EOF`;
  return pdf;
}
