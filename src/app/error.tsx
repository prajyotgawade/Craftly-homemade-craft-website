"use client";

import React, { useEffect } from "react";
import { AlertCircle } from "lucide-react";
import { EmptyState } from "@/components/ui/EmptyState";
import { Button } from "@/components/ui/Button";

/**
 * Route error boundary (Phase 8F). Never renders the raw error message to
 * the customer — only a digest reference — and reports the failure to
 * /api/client-errors, which scrubs PII before it reaches the monitor.
 */
export default function RouteError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    // Structured report; the server redacts personal data (Phase 8F).
    void fetch("/api/client-errors", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        message: error.message,
        digest: error.digest || "",
        route: window.location.pathname,
      }),
      keepalive: true,
    }).catch(() => {
      // Reporting must never break the recovery UI.
    });

    if (process.env.NODE_ENV !== "production") {
      console.error("Application error:", error);
    }
  }, [error]);

  return (
    <div className="py-16 max-w-lg mx-auto text-center space-y-4">
      <EmptyState
        icon={<AlertCircle className="w-10 h-10 text-status-error" />}
        title="Something went wrong"
        description="We ran into an unexpected error while loading this page. Please try refreshing or return home."
      />
      {error.digest ? (
        <p className="text-caption text-text-muted">Reference: {error.digest}</p>
      ) : null}
      <div className="flex justify-center gap-3 -mt-4">
        <Button variant="secondary" size="md" onClick={() => reset()}>
          Try Again
        </Button>
        <Button variant="primary" size="md" onClick={() => (window.location.href = "/")}>
          Go to Home
        </Button>
      </div>
    </div>
  );
}
