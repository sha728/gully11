import type { Metadata } from "next";

/** The one address search engines should list: whatifxi.com. Every production build
 * points canonical tags, the sitemap and link previews here, including the Vercel copy
 * (gully11-dev.vercel.app), so Google treats that copy as a mirror rather than a second
 * site. NEXT_PUBLIC_SITE_URL overrides it; development uses localhost. */
export const SITE_URL = (
  process.env.NEXT_PUBLIC_SITE_URL ??
  (process.env.NODE_ENV === "production" ? "https://whatifxi.com" : "http://localhost:3001")
).replace(/\/$/, "");

export const SITE_NAME = "What If XI";
/** How else people type it: the wordmark reads "Whatif XI", the domain "whatifxi". */
export const SITE_ALT_NAMES = ["Whatif XI", "WhatIfXI", "whatifxi.com"];

const SHARE = { url: "/art/share.jpg", width: 1200, height: 630, alt: "What If XI: stumps and a ball under floodlights" };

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
