import type { NextConfig } from "next";

// Security headers applied to every route. No Content-Security-Policy
// is set here: a CSP needs a tested allow-list for the app's own assets
// and Supabase/Stripe hosts, and a wrong one would break sign-in and
// checkout. Adding a tested CSP is a remaining hardening task (see
// IMPLEMENTATION_REPORT.md).
const nextConfig: NextConfig = {
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          {
            key: "Permissions-Policy",
            value: "camera=(), microphone=(), geolocation=()",
          },
          { key: "X-DNS-Prefetch-Control", value: "on" },
          {
            key: "Strict-Transport-Security",
            value: "max-age=63072000; includeSubDomains; preload",
          },
        ],
      },
    ];
  },
};

export default nextConfig;
