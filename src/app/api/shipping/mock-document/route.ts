/**
 * GET /api/shipping/mock-document?type=label|manifest&ref=...
 *
 * Generates the mock shipping label / manifest PDF (Phase 8E) so demo mode
 * has real, openable documents. No credentials, no database — the URL is
 * handed out by `MockShippingService`.
 */

import { buildMockPdf } from "@/lib/shipping/mockPdf";
import { getShippingMode } from "@/lib/shipping/config";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: Request): Promise<Response> {
  // Mock documents exist for demo mode only — never on a live deployment.
  if (getShippingMode() !== "mock") {
    return new Response("Not found", { status: 404 });
  }

  const url = new URL(request.url);
  const kind = url.searchParams.get("type") === "manifest" ? "manifest" : "label";
  const ref = (url.searchParams.get("ref") ?? "unknown").slice(0, 60);
  const awb = (url.searchParams.get("awb") ?? "").slice(0, 40);
  // Header-safe filename: no quotes, slashes or control characters can be
  // injected into Content-Disposition through query parameters.
  const safeRef = ref.replace(/[^A-Za-z0-9._-]/g, "-").slice(0, 40) || "unknown";

  const title = kind === "manifest" ? "MOCK MANIFEST" : "MOCK SHIPPING LABEL";
  const lines = [
    title,
    `Reference: ${ref}`,
    ...(awb ? [`AWB: ${awb}`] : []),
    `Generated: ${new Date().toISOString()}`,
    "",
    "This is a mock document produced by Craftly demo mode.",
    "No courier booking exists. Configure SHIPROCKET_EMAIL and",
    "SHIPROCKET_PASSWORD to generate real labels.",
  ];

  const pdf = buildMockPdf(lines);
  return new Response(pdf, {
    status: 200,
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename="${kind}-${safeRef}.pdf"`,
      "Cache-Control": "no-store",
    },
  });
}
