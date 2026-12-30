"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";

/**
 * Registers /sw.js in production only (Phase 8F). Dev keeps the browser
 * default so hot reload and the Next.js overlay are never intercepted by a
 * stale cache. Authenticated/API requests are excluded inside the worker
 * itself (see public/sw.js).
 */
export function ServiceWorkerRegister(): React.ReactNode {
  const pathname = usePathname();

  useEffect(() => {
    if (process.env.NODE_ENV !== "production") return;
    if (typeof window === "undefined" || !("serviceWorker" in navigator)) return;
    // Never register inside the admin shell.
    if (pathname?.startsWith("/admin")) return;

    const register = () => {
      navigator.serviceWorker
        .register("/sw.js", { scope: "/" })
        .catch(() => {
          // Offline support is progressive enhancement — never block the app.
        });
    };

    // Defer until the page is fully loaded and the browser has had a moment
    // to paint: SW install pre-caches /offline + /manifest.json, and doing
    // that during the initial render competes with LCP.
    const schedule = () => window.setTimeout(register, 1000);
    if (document.readyState === "complete") {
      schedule();
    } else {
      window.addEventListener("load", schedule, { once: true });
      return () => window.removeEventListener("load", schedule);
    }
  }, [pathname]);

  return null;
}
