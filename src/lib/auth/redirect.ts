/**
 * Shared open-redirect protection for post-login navigation.
 *
 * Only same-origin, absolute-path URLs are accepted. Protocol-relative URLs
 * (`//evil.com`), scheme URLs and backslash tricks are rejected, so the value
 * is safe to place in `redirectTo` and `router.replace`.
 */
export function sanitizeNextPath(
  rawNext: string | null | undefined,
  fallback = "/account"
): string {
  if (!rawNext) return fallback;

  const value = rawNext.trim();
  if (!value.startsWith("/")) return fallback;
  if (value.startsWith("//")) return fallback;
  if (value.includes("\\")) return fallback;
  if (/[\u0000-\u001f\u007f]/.test(value)) return fallback;
  if (value.startsWith("/auth/")) return fallback;

  try {
    // Resolve against a fixed origin and verify the path stays on that origin.
    const url = new URL(value, "https://craftly.in");
    if (url.origin !== "https://craftly.in") return fallback;
    if (!url.pathname.startsWith("/")) return fallback;
    return `${url.pathname}${url.search}${url.hash}`;
  } catch {
    return fallback;
  }
}
