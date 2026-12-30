import { type ClassValue, clsx } from "clsx";
import { extendTailwindMerge } from "tailwind-merge";

/**
 * tailwind-merge does not know Craftly's custom font-size tokens
 * (tailwind.config.ts) and treats `text-caption`, `text-body-sm`, … as *color*
 * classes — so `cn("text-text-inverse", "text-caption")` silently strips the
 * text color, leaving dark text on primary buttons (WCAG contrast failure).
 * Registering the tokens in the `font-size` group keeps size and color
 * independent, regardless of argument order.
 */
const twMerge = extendTailwindMerge({
  extend: {
    classGroups: {
      "font-size": [
        {
          text: [
            "display-lg",
            "display-sm",
            "h1",
            "h2",
            "h3",
            "h4",
            "body",
            "body-sm",
            "caption",
            "caption-xs",
          ],
        },
      ],
    },
  },
});

/**
 * Merges Tailwind and conditional class names without specificity collision.
 */
export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

/**
 * Format numbers into Indian Rupee currency format (e.g. ₹1,299 or ₹1,49,000)
 */
export function formatINR(amount: number): string {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(amount);
}

/**
 * Calculate discount percentage from MRP and Selling Price
 */
export function calculateDiscount(price: number, mrp: number): number {
  if (!mrp || mrp <= price) return 0;
  return Math.round(((mrp - price) / mrp) * 100);
}

