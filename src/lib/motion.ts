import { Variants, Transition } from "framer-motion";

/**
 * Shared motion standards for Craftly.
 * Designed for 60fps micro-interactions, responsive tap states, and smooth sheet transitions.
 */

export const transitions = {
  springFast: {
    type: "spring",
    stiffness: 400,
    damping: 30,
  } as Transition,
  springGentle: {
    type: "spring",
    stiffness: 300,
    damping: 28,
  } as Transition,
  springBouncy: {
    type: "spring",
    stiffness: 450,
    damping: 22,
  } as Transition,
  smoothEase: {
    duration: 0.22,
    ease: [0.22, 1, 0.36, 1], // ease-out quad/cubic curve
  } as Transition,
  pageTransition: {
    duration: 0.22,
    ease: [0.16, 1, 0.3, 1],
  } as Transition,
};

// Tap micro-interaction (touch targets scale slightly down)
export const tapScale = {
  scale: 0.965,
  transition: { duration: 0.08, ease: "easeInOut" },
};

export const hoverScale = {
  scale: 1.02,
  transition: { duration: 0.15, ease: "easeOut" },
};

// Fade up variant
export const fadeInUp: Variants = {
  hidden: { opacity: 0, y: 14 },
  visible: {
    opacity: 1,
    y: 0,
    transition: transitions.smoothEase,
  },
  exit: {
    opacity: 0,
    y: 8,
    transition: { duration: 0.15, ease: "easeIn" },
  },
};

// Subtle page transition variant
export const pageVariants: Variants = {
  initial: {
    opacity: 0,
    y: 6,
  },
  animate: {
    opacity: 1,
    y: 0,
    transition: transitions.pageTransition,
  },
  exit: {
    opacity: 0,
    y: -4,
    transition: { duration: 0.15, ease: "easeIn" },
  },
};

// Stagger parent container
export const staggerContainer = (staggerChildren = 0.06, delayChildren = 0.04): Variants => ({
  hidden: { opacity: 0 },
  visible: {
    opacity: 1,
    transition: {
      staggerChildren,
      delayChildren,
    },
  },
});

// Stagger child item
export const staggerItem: Variants = {
  hidden: { opacity: 0, y: 12 },
  visible: {
    opacity: 1,
    y: 0,
    transition: transitions.smoothEase,
  },
};

// Bottom sheet slide variant
export const sheetVariants: Variants = {
  hidden: { y: "100%", opacity: 0.9 },
  visible: {
    y: 0,
    opacity: 1,
    transition: {
      type: "spring",
      damping: 32,
      stiffness: 340,
    },
  },
  exit: {
    y: "100%",
    opacity: 0.9,
    transition: {
      duration: 0.2,
      ease: [0.32, 0, 0.67, 0],
    },
  },
};

// Modal pop variant
export const modalVariants: Variants = {
  hidden: { opacity: 0, scale: 0.94, y: 10 },
  visible: {
    opacity: 1,
    scale: 1,
    y: 0,
    transition: transitions.springGentle,
  },
  exit: {
    opacity: 0,
    scale: 0.96,
    y: 6,
    transition: { duration: 0.16, ease: "easeInOut" },
  },
};

// Backdrop fade variant
export const backdropVariants: Variants = {
  hidden: { opacity: 0 },
  visible: {
    opacity: 1,
    transition: { duration: 0.2 },
  },
  exit: {
    opacity: 0,
    transition: { duration: 0.15 },
  },
};

// Admin sidebar collapse/expand variant
export const sidebarVariants: Variants = {
  expanded: { width: "16rem" }, // 64 = 16rem
  collapsed: { width: "5rem" }, // 20 = 5rem
};

// Mobile drawer slide variant
export const drawerVariants: Variants = {
  hidden: { x: "-100%", opacity: 0 },
  visible: {
    x: 0,
    opacity: 1,
    transition: {
      type: "spring",
      damping: 32,
      stiffness: 340,
    },
  },
  exit: {
    x: "-100%",
    opacity: 0,
    transition: {
      duration: 0.2,
      ease: [0.32, 0, 0.67, 0],
    },
  },
};

