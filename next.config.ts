import type { NextConfig } from "next";

// Set here rather than in a host-specific file so every deployment gets them.
const SECURITY_HEADERS = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" }
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // Every screen has its own address (lib/route.ts); one client page draws them all, so these paths serve `/`
  // and the browser keeps the address. Keep in sync with APP_PATH_SOURCES in lib/route.ts.
  rewrites() {
    return ["/quest/:id", "/campaigns", "/campaigns/:region", "/quests", "/profile"].map((source) => ({ source, destination: "/" }));
  },
  headers() {
    return [
      { source: "/(.*)", headers: SECURITY_HEADERS },
      // Python for Run basic lives under a versioned folder (public/pyodide/<version>/), so it never changes in place.
      { source: "/pyodide/:path*", headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }] },
      // The engine changes with each deploy: always revalidate (cheap; the files are small).
      { source: "/engine/:path*", headers: [{ key: "Cache-Control", value: "no-cache" }] }
    ];
  }
};

export default nextConfig;
