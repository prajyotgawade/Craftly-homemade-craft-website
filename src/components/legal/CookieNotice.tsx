"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { Cookie } from "lucide-react";

const STORAGE_KEY = "craftly.cookie_notice_dismissed_v1";

/**
 * Essential-storage cookie notice (Phase 8F).
 *
 * Craftly runs no advertising or analytics scripts — only a session cookie
 * and local storage for cart/wishlist/preferences. This short notice says
 * exactly that and links to the Privacy Policy. Dismissal is remembered in
 * localStorage (which is itself essential storage).
 */
export const CookieNotice: React.FC = () => {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    try {
      if (!localStorage.getItem(STORAGE_KEY)) setVisible(true);
    } catch {
      // Storage blocked → stay quiet rather than trap the user.
    }
  }, []);

  const dismiss = () => {
    setVisible(false);
    try {
      localStorage.setItem(STORAGE_KEY, "1");
    } catch {
      // Ignore: dismissal is best-effort.
    }
  };

  if (!visible) return null;

  return (
    <div
      role="region"
      aria-label="Cookie notice"
      className="fixed inset-x-0 bottom-[calc(env(safe-area-inset-bottom)+4.5rem)] lg:bottom-4 z-40 px-4"
    >
      <div className="mx-auto max-w-3xl bg-surface border border-border shadow-soft-md rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center gap-3">
        <div className="flex items-start gap-3 flex-1 min-w-0">
          <Cookie
            className="w-5 h-5 text-primary shrink-0 mt-0.5"
            aria-hidden="true"
          />
          <p className="text-caption text-text-secondary leading-relaxed">
            We use only essential storage (sign-in session, cart and
            preferences) — no tracking cookies. Read our{" "}
            <Link
              href="/privacy"
              className="text-primary font-semibold underline underline-offset-2"
            >
              Privacy Policy
            </Link>
            .
          </p>
        </div>
        <button
          type="button"
          onClick={dismiss}
          className="shrink-0 min-h-[44px] px-6 rounded-xl bg-primary text-text-inverse text-body-sm font-semibold hover:bg-primary-hover transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
        >
          Got it
        </button>
      </div>
    </div>
  );
};
