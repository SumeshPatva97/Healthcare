import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // Images and product documents can be 5 MB. The API enforces the exact limit.
  experimental: { serverActions: { bodySizeLimit: "6mb" } },
  headers: async () => [
    {
      source: "/:path*",
      headers: [
        // Browsers use this only when the page came over HTTPS.
        { key: "Strict-Transport-Security", value: "max-age=31536000" },
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "X-Frame-Options", value: "DENY" },
        { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
      ],
    },
  ],
};

export default nextConfig;
