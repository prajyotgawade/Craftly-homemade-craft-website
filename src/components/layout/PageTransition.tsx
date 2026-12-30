"use client";

import React from "react";
import { usePathname } from "next/navigation";

/**
 * Lightweight, non-blocking route transition wrapper.
 * Avoids wrapping entire Next.js App Router pages in AnimatePresence mode="wait",
 * which delays route mounts and conflicts with shared layout animations.
 */
export const PageTransition: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const pathname = usePathname();

  return (
    <div key={pathname} className="w-full flex-1 animate-page-enter">
      {children}
    </div>
  );
};
