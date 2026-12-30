/**
 * Next.js configuration (Phase 8F: production hardening).
 *
 * Environment guard + static security headers live here because they must
 * apply to every response, including static assets. The Content-Security-
 * Policy is set in src/middleware.ts (see src/lib/security/csp.ts).
 */

// ---------------------------------------------------------------------------
// Environment separation: a production build must never ship the mock data
// layer or the dev simulators. The app falls back to mock when the variable
// is missing, so anything other than an explicit "supabase" fails the build
// (and any CI/Vercel deploy) instead of failing later.
// ---------------------------------------------------------------------------
if (process.env.NODE_ENV === "production" && process.env.NEXT_PUBLIC_DATA_MODE !== "supabase") {
  throw new Error(
    "[craftly] Refusing to build: NEXT_PUBLIC_DATA_MODE must be \"supabase\" " +
      "when NODE_ENV=production (mock mode is development-only)."
  );
}

/** Headers applied to every response (see docs/LAUNCH.md for the rationale). */
const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  {
    key: "Permissions-Policy",
    value:
      "camera=(), microphone=(), geolocation=(), payment=(), usb=(), " +
      "accelerometer=(), gyroscope=(), magnetometer=(), autoplay=()",
  },
  { key: "X-DNS-Prefetch-Control", value: "on" },
  // HSTS is intentionally NOT set here: static headers are sent for every
  // host, including plain-HTTP localhost, and browsers honor HSTS on
  // localhost — breaking all subsequent local requests with SSL errors.
  // It is issued from src/middleware.ts for non-local hosts only.
];

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  images: {
    // Phase 8C: every optimized image is built by the ImageKit loader in
    // src/lib/imagekit/nextImageLoader.ts (URL logic lives in src/lib/images.ts).
    loader: "custom",
    loaderFile: "./src/lib/imagekit/nextImageLoader.ts",
    remotePatterns: [
      {
        protocol: "https",
        hostname: "ik.imagekit.io",
      },
    ],
    // Admin uploads may be SVG-free, but local SVG assets (logos/icons served
    // through /public) must not be blocked by the optimizer; the CSP prevents
    // any script execution inside served SVGs.
    dangerouslyAllowSVG: true,
    contentSecurityPolicy:
      "default-src 'self'; script-src 'none'; sandbox;",
  },
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: securityHeaders,
      },
    ];
  },
};

export default nextConfig;
