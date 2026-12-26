import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // Business documents can be 5 MB. The API enforces the exact limit.
  experimental: { serverActions: { bodySizeLimit: "6mb" } },
  headers: async () => [
    {
      source: "/:path*",
      headers: [
        { key: "Strict-Transport-Security", value: "max-age=31536000" },
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
      ],
    },
    // The preview is shown inside the admin panel. Its Content-Security-Policy names the only website that may do so.
    { source: "/((?!preview$).*)", headers: [{ key: "X-Frame-Options", value: "DENY" }] },
  ],
};

export default nextConfig;
