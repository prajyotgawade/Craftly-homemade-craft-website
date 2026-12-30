"use client";

import React, { useState } from "react";
import Link from "next/link";
import { motion, AnimatePresence } from "framer-motion";
import { X } from "lucide-react";
import { Container } from "./Container";
import { useStoreSettings } from "@/hooks/useStoreSettings";

export const AnnouncementBar: React.FC = () => {
  const [dismissed, setDismissed] = useState(false);
  const settings = useStoreSettings();
  const announcement = settings.announcement;

  if (!announcement.enabled || dismissed) return null;

  return (
    <AnimatePresence>
      <motion.aside
        initial={{ height: 0, opacity: 0 }}
        animate={{ height: "auto", opacity: 1 }}
        exit={{ height: 0, opacity: 0 }}
        transition={{ duration: 0.2 }}
        aria-label="Announcement"
        className="relative bg-primary text-text-inverse text-caption-xs sm:text-caption font-medium py-2 overflow-hidden z-40 border-b border-primary-hover/40"
      >
        <Container className="flex items-center justify-between gap-3 text-center">
          <div className="flex-1 flex items-center justify-center min-w-0">
            {announcement.link ? (
              <Link
                href={announcement.link}
                className="hover:underline underline-offset-2 truncate"
              >
                {announcement.text}
              </Link>
            ) : (
              <span className="truncate">{announcement.text}</span>
            )}
          </div>

          <button
            type="button"
            onClick={() => setDismissed(true)}
            aria-label="Dismiss announcement"
            className="min-w-[44px] min-h-[44px] -my-2 -mr-2 flex items-center justify-center rounded text-white/85 hover:text-white hover:bg-black/10 transition-colors"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </Container>
      </motion.aside>
    </AnimatePresence>
  );
};
