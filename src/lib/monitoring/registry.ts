/**
 * Error-reporter registry (Phase 8F).
 *
 * Pure holder with NO `server-only` marker and NO env reads, so modules that
 * are reachable from client bundles (notably `serverLogger`, via `errors.ts`)
 * can call `getErrorReporter()` safely:
 *   * In the browser the registry holds the no-op reporter → cheap no-op.
 *   * On the server, importing `./index` (server-only) installs the real
 *     adapter into this registry at module load.
 *
 * The interface, the Sentry adapter and the DSN live in `./index.ts` — the
 * client bundle must never reach that module (the secrets scan enforces it).
 */

export type ErrorSeverity = "fatal" | "error" | "warning" | "info";

export interface ErrorContext {
  /** Stable area name, e.g. "webhook", "checkout", "cron". */
  area?: string;
  severity?: ErrorSeverity;
  /** Extra structured detail — scrubbed before sending. */
  tags?: Record<string, string>;
}

export interface ErrorReporter {
  captureException(error: unknown, context?: ErrorContext): void;
  captureMessage(message: string, context?: ErrorContext): void;
}

/** Default: does nothing, never throws. */
export const noopErrorReporter: ErrorReporter = {
  captureException() {},
  captureMessage() {},
};

let active: ErrorReporter = noopErrorReporter;

/** The reporter installed for this process (no-op until `./index` loads). */
export function getErrorReporter(): ErrorReporter {
  return active;
}

/** Installs a reporter (called by the server-only adapter module). */
export function setErrorReporter(reporter: ErrorReporter | null): void {
  active = reporter ?? noopErrorReporter;
}
