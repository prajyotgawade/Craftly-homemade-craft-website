import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        background: "var(--background)",
        surface: {
          DEFAULT: "var(--surface)",
          soft: "var(--surface-soft)",
          muted: "var(--surface-muted)",
        },
        primary: {
          DEFAULT: "var(--primary)",
          hover: "var(--primary-hover)",
          subtle: "var(--primary-subtle)",
        },
        secondary: {
          DEFAULT: "var(--secondary)",
          hover: "var(--secondary-hover)",
          subtle: "var(--secondary-subtle)",
        },
        text: {
          primary: "var(--text-primary)",
          secondary: "var(--text-secondary)",
          muted: "var(--text-muted)",
          inverse: "var(--text-inverse)",
        },
        border: {
          DEFAULT: "var(--border)",
          focus: "var(--border-focus)",
        },
        status: {
          success: "var(--success)",
          "success-subtle": "var(--success-subtle)",
          error: "var(--error)",
          "error-subtle": "var(--error-subtle)",
          warning: "var(--warning)",
          "warning-subtle": "var(--warning-subtle)",
          info: "var(--info)",
          "info-subtle": "var(--info-subtle)",
        },
      },
      borderRadius: {
        xs: "var(--radius-xs)",
        sm: "var(--radius-sm)",
        md: "var(--radius-md)",
        lg: "var(--radius-lg)",
        xl: "var(--radius-xl)",
        full: "var(--radius-full)",
      },
      fontFamily: {
        sans: ["var(--font-jakarta)", "system-ui", "sans-serif"],
      },
      fontSize: {
        // Clear Type Scale (Mobile-first, responsive)
        "display-lg": ["2.25rem", { lineHeight: "2.75rem", letterSpacing: "-0.03em", fontWeight: "700" }], // 36px
        "display-sm": ["1.875rem", { lineHeight: "2.375rem", letterSpacing: "-0.025em", fontWeight: "700" }], // 30px
        h1: ["1.5rem", { lineHeight: "2rem", letterSpacing: "-0.02em", fontWeight: "700" }], // 24px
        h2: ["1.25rem", { lineHeight: "1.75rem", letterSpacing: "-0.015em", fontWeight: "600" }], // 20px
        h3: ["1.125rem", { lineHeight: "1.625rem", letterSpacing: "-0.01em", fontWeight: "600" }], // 18px
        h4: ["1rem", { lineHeight: "1.5rem", letterSpacing: "-0.005em", fontWeight: "600" }], // 16px
        body: ["0.9375rem", { lineHeight: "1.45rem", letterSpacing: "0", fontWeight: "400" }], // 15px
        "body-sm": ["0.84375rem", { lineHeight: "1.35rem", letterSpacing: "0.01em", fontWeight: "400" }], // 13.5px
        caption: ["0.75rem", { lineHeight: "1.125rem", letterSpacing: "0.02em", fontWeight: "500" }], // 12px
        "caption-xs": ["0.6875rem", { lineHeight: "1rem", letterSpacing: "0.02em", fontWeight: "500" }], // 11px
      },
      boxShadow: {
        "soft-xs": "0 1px 2px 0 rgba(31, 27, 22, 0.04)",
        "soft-sm": "0 2px 6px 0 rgba(31, 27, 22, 0.06)",
        "soft-md": "0 4px 16px -2px rgba(31, 27, 22, 0.08), 0 2px 6px -1px rgba(31, 27, 22, 0.04)",
        "soft-lg": "0 12px 28px -4px rgba(31, 27, 22, 0.12), 0 4px 12px -2px rgba(31, 27, 22, 0.06)",
        "soft-xl": "0 20px 38px -6px rgba(31, 27, 22, 0.16), 0 8px 16px -4px rgba(31, 27, 22, 0.08)",
        "bottom-nav": "0 -4px 20px rgba(31, 27, 22, 0.06)",
        "top-bar": "0 4px 20px rgba(31, 27, 22, 0.05)",
      },
      minHeight: {
        touch: "44px",
      },
      minWidth: {
        touch: "44px",
      },
    },
  },
  plugins: [],
};

export default config;

