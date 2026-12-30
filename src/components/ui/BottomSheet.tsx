"use client";

import React, { useEffect, useCallback } from "react";
import { motion, AnimatePresence, PanInfo, useDragControls } from "framer-motion";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";
import { sheetVariants, backdropVariants } from "@/lib/motion";

export interface BottomSheetProps {
  isOpen: boolean;
  onClose: () => void;
  title?: string;
  children: React.ReactNode;
  className?: string;
}

/**
 * Mobile-first BottomSheet with swipe-down-to-dismiss gesture and safe-area support.
 *
 * @example
 * ```tsx
 * <BottomSheet isOpen={isOpen} onClose={() => setIsOpen(false)} title="Filter Products">
 *   <div>Filters...</div>
 * </BottomSheet>
 * ```
 */
export const BottomSheet: React.FC<BottomSheetProps> = ({
  isOpen,
  onClose,
  title,
  children,
  className,
}) => {
  const dragControls = useDragControls();

  const handleKeyDown = useCallback(
    (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    },
    [onClose]
  );

  useEffect(() => {
    if (isOpen) {
      document.body.style.overflow = "hidden";
      window.addEventListener("keydown", handleKeyDown);
    } else {
      document.body.style.overflow = "";
    }
    return () => {
      document.body.style.overflow = "";
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [isOpen, handleKeyDown]);

  const handleDragEnd = (_: unknown, info: PanInfo) => {
    // If dragged down past 120px or with strong downward velocity, dismiss
    if (info.offset.y > 120 || info.velocity.y > 400) {
      onClose();
    }
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-4"
        >
          {/* Backdrop */}
          <motion.div
            variants={backdropVariants}
            initial="hidden"
            animate="visible"
            exit="exit"
            onClick={onClose}
            className="fixed inset-0 bg-text-primary/40 backdrop-blur-sm"
          />

          {/* Sheet */}
          <motion.div
            variants={sheetVariants}
            initial="hidden"
            animate="visible"
            exit="exit"
            drag="y"
            dragControls={dragControls}
            dragListener={false}
            dragConstraints={{ top: 0 }}
            dragElastic={{ top: 0, bottom: 0.6 }}
            onDragEnd={handleDragEnd}
            className={cn(
              "relative w-full max-w-lg bg-surface rounded-t-3xl sm:rounded-2xl shadow-soft-xl border-t sm:border border-border p-6 pt-3 pb-safe max-h-[90vh] overflow-y-auto z-10",
              className
            )}
          >
            {/* Grab handle indicator */}
            <div
              onPointerDown={(e) => dragControls.start(e)}
              className="flex justify-center pb-3 pt-1 touch-none cursor-grab active:cursor-grabbing"
            >
              <div className="w-12 h-1.5 bg-border rounded-full" />
            </div>

            {/* Header */}
            <div className="flex items-center justify-between pb-3 border-b border-border/50">
              <h3 className="text-h3 font-semibold text-text-primary">{title}</h3>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close sheet"
                className="min-w-[44px] min-h-[44px] -mr-2 flex items-center justify-center text-text-secondary hover:text-text-primary rounded-xl hover:bg-surface-soft transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Body */}
            <div className="mt-4">{children}</div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};

