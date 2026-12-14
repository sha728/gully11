import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/site";

// Everything public may be crawled; rooms, drafts and matches carry their own noindex
// (a Disallow here would hide that tag from crawlers that find them by link).
export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: "*", allow: "/" },
    sitemap: `${SITE_URL}/sitemap.xml`,
    host: SITE_URL,
  };
}
