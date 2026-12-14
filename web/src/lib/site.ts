import type { Metadata } from "next";

/** Where the site lives. Set NEXT_PUBLIC_SITE_URL once the domain is live; on Vercel
 * the production address stands in until then, and localhost in development. */
export const SITE_URL = (
  process.env.NEXT_PUBLIC_SITE_URL ??
  (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : "http://localhost:3001")
).replace(/\/$/, "");

export const SITE_NAME = "Selector XI";

const SHARE = { url: "/art/share.jpg", width: 1200, height: 630, alt: "Selector XI: stumps and a ball under floodlights" };

/** A page's title, description, canonical address and link-preview tags in one place.
 * `path` is the address search engines should treat as the page (no filters that only
 * re-sort it). `ownImage`: the page has an opengraph-image file beside it, which only
 * shows if the metadata names no picture of its own. */
export function pageMeta({ title, description, path, noindex, ownImage }: {
  title: string; description: string; path?: string; noindex?: boolean; ownImage?: boolean;
}): Metadata {
  return {
    title,
    description,
    ...(path ? { alternates: { canonical: path } } : {}),
    ...(noindex ? { robots: { index: false, follow: true } } : {}),
    openGraph: { type: "website", siteName: SITE_NAME, title, description, ...(path ? { url: path } : {}), ...(ownImage ? {} : { images: [SHARE] }) },
    twitter: { card: "summary_large_image", title, description },
  };
}

/** Pages that are one person's room, draft or match: reachable by link, kept out of search. */
export const PRIVATE: Metadata = { robots: { index: false, follow: false } };

/** Structured data for search engines, as a <script type="application/ld+json">. */
export function jsonLd(data: object) {
  return { __html: JSON.stringify(data).replace(/</g, "\\u003c") };
}
