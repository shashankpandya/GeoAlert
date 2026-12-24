import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // /classic/ is a static page in public/classic — Next does not serve directory indexes by itself.
  async rewrites() {
    return [{ source: "/classic", destination: "/classic/index.html" }];
  },
  async headers() {
    return [
      // Classic version — no strict CSP (loads external CDN scripts + tiles)
      {
        source: "/classic/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
        ],
      },
      // App routes. The browser talks only to this site and to OpenStreetMap for map tiles.
      {
        source: "/((?!classic).*)",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          {
            key: "Content-Security-Policy",
            value: [
              "default-src 'self'",
              // React needs eval only in development.
              `script-src 'self' 'unsafe-inline'${process.env.NODE_ENV === "production" ? "" : " 'unsafe-eval'"}`,
              "style-src 'self' 'unsafe-inline'",
              "img-src 'self' data: blob: https://tile.openstreetmap.org",
              "connect-src 'self' https://tile.openstreetmap.org",
              "worker-src 'self' blob:",
              "object-src 'none'",
              "base-uri 'self'",
              "form-action 'self'",
              "frame-ancestors 'none'",
            ].join("; "),
          },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "geolocation=(self), camera=(), microphone=()" },
        ],
      },
      // Browsers must always check for a newer service worker.
      { source: "/sw.js", headers: [{ key: "Cache-Control", value: "no-cache" }] },
    ];
  },
};

export default nextConfig;
