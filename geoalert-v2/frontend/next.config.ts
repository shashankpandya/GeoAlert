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
      // App routes
      {
        source: "/((?!classic).*)",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          {
            key: "Content-Security-Policy",
            value: [
              "default-src 'self'",
              "script-src 'self' 'unsafe-eval' 'unsafe-inline'",
              "style-src 'self' 'unsafe-inline'",
              // img-src: allow OSM tiles from ALL valid origins MapLibre uses
              "img-src 'self' data: blob: https://tile.openstreetmap.org https://*.tile.openstreetmap.org https://*.openstreetmap.org",
              // connect-src: allow API + tile downloads
              "connect-src 'self' http://localhost:8000 https://geoalert-1.onrender.com https://eonet.gsfc.nasa.gov https://earthquake.usgs.gov https://tile.openstreetmap.org https://*.tile.openstreetmap.org https://*.openstreetmap.org",
              "worker-src 'self' blob:",
              "frame-ancestors 'none'",
            ].join("; "),
          },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        ],
      },
    ];
  },
};

export default nextConfig;
