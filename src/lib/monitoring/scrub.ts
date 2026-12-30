/**
 * Deep scrubbing for anything that might reach an error tracker (Phase 8F).
 *
 * Personal data (names, addresses, phones, emails), credentials and payment
 * references are removed BEFORE a payload leaves the server. Used by the
 * monitoring adapter and the client-error intake route.
 *
 * Pure module — no env, no `server-only` — so Node tests can drive it.
 */

const SENSITIVE_KEY_RE =
  /(email|phone|address|password|secret|token|authorization|cookie|session|card|cvv|utr|ifsc|bank|account|api[-_]?key|nonce)/i;

const EMAIL_RE = /[^\s"'<>@]+@[^\s"'<>]+\.[^\s'<>"&]{2,}/g;
/** Indian mobile / long digit runs (UTR, card-ish) — kept out of reports. */
const LONG_DIGITS_RE = /\b\d{9,}\b/g;

const MAX_DEPTH = 6;
const MAX_ARRAY = 20;
const MAX_STRING = 500;

const REDACTED = "[redacted]";

/** Scrubs free text: emails and long digit runs are replaced. */
export function scrubText(value: string): string {
  return value
    .replace(EMAIL_RE, "[redacted-email]")
    .replace(LONG_DIGITS_RE, "[redacted-number]")
    .slice(0, MAX_STRING);
}

/**
 * Returns a deep copy with sensitive keys redacted and sensitive string
 * values scrubbed. Never mutates the input.
 */
export function scrubEventData<T>(input: T, depth = 0): T {
  if (input === null || input === undefined) return input;

  if (typeof input === "string") return scrubText(input) as unknown as T;

  if (typeof input !== "object") return input;

  if (depth >= MAX_DEPTH) return "[depth-limit]" as unknown as T;

  if (Array.isArray(input)) {
    return input
      .slice(0, MAX_ARRAY)
      .map((entry) => scrubEventData(entry, depth + 1)) as unknown as T;
  }

  const output: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(input as Record<string, unknown>)) {
    if (SENSITIVE_KEY_RE.test(key)) {
      output[key] = REDACTED;
      continue;
    }
    output[key] = scrubEventData(value, depth + 1);
  }
  return output as unknown as T;
}
