import type { MetadataRoute } from "next";
import { siteUrl } from "@/lib/catalogue-seo";

// Read when asked for, because the address of the website is not known while building.
export const dynamic = "force-dynamic";

export default function robots(): MetadataRoute.Robots {
  return { rules: { userAgent: "*", allow: "/", disallow: ["/account", "/preview", "/newsletter/"] }, sitemap: siteUrl("/sitemap.xml") };
}
