/**
 * Error reporting interface + adapters (Phase 8F).
 *
 * The app only ever talks to `getErrorReporter()`:
 *   * Sentry adapter — used when SENTRY_DSN (server-only) is set. Sends a
 *     minimal envelope straight to Sentry's ingestion API, so no SDK ships
 *     to the browser and no dependency is added. Every payload passes
 *     through `scrubEventData` first (no addresses, phones, emails,
 *     credentials or payment references leave the server).
 *   * No-op adapter — the default when the DSN is missing: `capture*` calls
 *     are cheap and never throw.
 *
 * Client components never import this module (server-only): browser errors
 * are posted to /api/client-errors, which reports through the same adapter.
 *
 * This module installs its adapter into the pure `./registry` at load time,
 * so `serverLogger` (reachable from client bundles via `errors.ts`) only
 * ever imports the registry — the client graph must never reach this file.
 */

import "server-only";
import { scrubEventData, scrubText } from "./scrub";
import {
  noopErrorReporter,
  getErrorReporter as getRegistryReporter,
  setErrorReporter,
  type ErrorContext,
  type ErrorReporter,
  type ErrorSeverity,
} from "./registry";

export type { ErrorContext, ErrorReporter, ErrorSeverity };

export function parseSentryDsn(dsn: string): {
  publicKey: string;
  host: string;
  projectId: string;
} | null {
  try {
    const url = new URL(dsn);
    const publicKey = url.username;
    const projectId = url.pathname.replace(/^\//, "");
    if (!url.protocol.startsWith("http") || !publicKey || !projectId) return null;
    return { publicKey, host: url.host, projectId };
  } catch {
    return null;
  }
}

function toEvent(
  level: ErrorSeverity,
  message: string,
  context?: ErrorContext
): Record<string, unknown> {
  const scrubbedTags = context?.tags
    ? scrubEventData(context.tags)
    : undefined;

  return {
    message: scrubText(message),
    level,
    platform: "node",
    timestamp: new Date().toISOString(),
    environment: process.env.VERCEL_ENV ?? process.env.NODE_ENV ?? "production",
    ...(context?.area ? { logger: scrubText(context.area) } : {}),
    ...(scrubbedTags ? { tags: scrubbedTags } : {}),
  };
}

/** Builds the Sentry reporter for a DSN. */
export function createSentryReporter(dsn: string): ErrorReporter | null {
  const parsed = parseSentryDsn(dsn);
  if (!parsed) return null;

  const endpoint = `https://${parsed.host}/api/${parsed.projectId}/envelope/`;
  const authHeader =
    `Sentry sentry_version=7, sentry_key=${parsed.publicKey}, ` +
    "sentry_client=craftly-server/1.0";

  const send = (event: Record<string, unknown>): void => {
    const eventId = crypto.randomUUID().replace(/-/g, "");
    const envelope =
      `${JSON.stringify({ event_id: eventId, sent_at: new Date().toISOString() })}\n` +
      `${JSON.stringify({ type: "event" })}\n` +
      `${JSON.stringify(event)}\n`;

    void fetch(endpoint, {
      method: "POST",
      headers: {
        "content-type": "application/x-sentry-envelope",
        "x-sentry-auth": authHeader,
      },
      body: envelope,
      signal: AbortSignal.timeout(4000),
      keepalive: true,
    }).catch(() => {
      // Monitoring must never affect the app.
    });
  };

  return {
    captureException(error, context) {
      const message =
        error instanceof Error
          ? `${error.name}: ${error.message}${error.stack ? `\n${scrubText(error.stack)}` : ""}`
          : typeof error === "string"
            ? error
            : "Unknown error";
      send(toEvent(context?.severity ?? "error", message, context));
    },
    captureMessage(message, context) {
      send(toEvent(context?.severity ?? "error", message, context));
    },
  };
}

let installed = false;

/**
 * Installs the configured adapter into the registry (idempotent). Runs at
 * module load so a side-effect import (`import "@/lib/monitoring"`) is
 * enough to activate reporting for that server entry.
 */
export function installErrorReporter(): void {
  const dsn = process.env.SENTRY_DSN?.trim();
  setErrorReporter((dsn && createSentryReporter(dsn)) || noopErrorReporter);
  installed = true;
}

/** Process-wide reporter: Sentry when SENTRY_DSN is set, no-op otherwise. */
export function getErrorReporter(): ErrorReporter {
  if (!installed) installErrorReporter();
  return getRegistryReporter();
}

/** True when error reporting is configured (used by health/docs). */
export function isErrorReportingEnabled(): boolean {
  const dsn = process.env.SENTRY_DSN?.trim();
  return Boolean(dsn && parseSentryDsn(dsn));
}

/** Test helper: clears the installed reporter so the next call re-reads env. */
export function resetErrorReporterForTests(): void {
  installed = false;
  setErrorReporter(null);
}

// Activate on import (side-effect imports in server entries).
installErrorReporter();
