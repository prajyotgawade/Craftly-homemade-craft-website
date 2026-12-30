import type { Metadata } from "next";
import Link from "next/link";
import { WifiOff } from "lucide-react";

export const metadata: Metadata = {
  title: "You are offline",
  robots: { index: false, follow: false },
};

/**
 * Minimal offline fallback (Phase 8F): shown by the service worker when a
 * page cannot be fetched and nothing is cached. Static, no data fetching.
 */
export default function OfflinePage() {
  return (
    <div className="flex flex-col items-center justify-center text-center py-16 px-4">
      <div
        className="w-16 h-16 rounded-2xl bg-primary-subtle text-primary flex items-center justify-center mb-5"
        aria-hidden="true"
      >
        <WifiOff className="w-8 h-8" />
      </div>
      <h1 className="text-h2 font-bold text-text-primary">
        You are offline
      </h1>
      <p className="text-body text-text-secondary mt-2 max-w-sm">
        It looks like your connection dropped. Check your network and try
        again — your cart is safe.
      </p>
      <Link
        href="/"
        className="mt-6 inline-flex items-center justify-center min-h-[48px] px-8 rounded-xl bg-primary text-text-inverse font-medium shadow-soft-sm hover:bg-primary-hover transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
      >
        Try again
      </Link>
    </div>
  );
}
