import { SITE_URL } from "@/lib/site";

// A route handler rather than robots.ts: Next's robots helper has no field for the
// Content-Signal line (contentsignals.org), which says how the content may be used.
// Everything public may be crawled; rooms, drafts and matches carry their own noindex
// (a Disallow here would hide that tag from crawlers that find them by link).
export const dynamic = "force-static";

export function GET() {
  const body = [
    "User-Agent: *",
    "Content-Signal: search=yes, ai-input=yes, ai-train=no",
    "Allow: /",
    "",
    `Host: ${SITE_URL}`,
    `Sitemap: ${SITE_URL}/sitemap.xml`,
    "",
  ].join("\n");
  return new Response(body, { headers: { "content-type": "text/plain; charset=utf-8" } });
}
