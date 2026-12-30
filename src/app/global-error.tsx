"use client";

import React, { useEffect } from "react";

/**
 * Last-resort error boundary (Phase 8F): replaces the ROOT layout when it
 * crashes, so it cannot rely on any app chrome, styles or providers. Kept
 * intentionally self-contained with inline styles — a broken root layout
 * means the Tailwind stylesheet may not have loaded either.
 */
export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    void fetch("/api/client-errors", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        message: error.message,
        digest: error.digest || "",
        route: "root-layout",
      }),
      keepalive: true,
    }).catch(() => {
      // Reporting must never break recovery.
    });

    if (process.env.NODE_ENV !== "production") {
      console.error("Root layout error:", error);
    }
  }, [error]);

  return (
    <html lang="en">
      <body
        style={{
          margin: 0,
          minHeight: "100dvh",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          gap: "16px",
          padding: "24px",
          textAlign: "center",
          fontFamily:
            "system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif",
          background: "#FBF8F4",
          color: "#1F1B16",
        }}
      >
        <h1 style={{ fontSize: "24px", margin: 0 }}>
          Something went wrong
        </h1>
        <p style={{ fontSize: "15px", color: "#5C554E", margin: 0, maxWidth: "420px" }}>
          We hit an unexpected error loading Craftly. Please try again, or
          come back in a few minutes.
        </p>
        {error.digest ? (
          <p style={{ fontSize: "12px", color: "#8A8178", margin: 0 }}>
            Reference: {error.digest}
          </p>
        ) : null}
        <button
          type="button"
          onClick={() => reset()}
          style={{
            marginTop: "8px",
            minHeight: "48px",
            padding: "0 32px",
            borderRadius: "12px",
            border: "none",
            background: "#B24A33",
            color: "#FFFFFF",
            fontSize: "15px",
            fontWeight: 600,
            cursor: "pointer",
          }}
        >
          Try again
        </button>
      </body>
    </html>
  );
}
