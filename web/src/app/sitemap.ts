import type { MetadataRoute } from "next";
import { api } from "@/lib/api";
import { SITE_URL } from "@/lib/site";

// Rebuilt once a day; the data refresh adds players and grounds slowly.
export const revalidate = 86400;

type Listing = { players: { id: string; last_year: number | null }[]; venues: string[] };

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const url = (path: string) => `${SITE_URL}${path}`;
  const pages: MetadataRoute.Sitemap = [
    { url: url("/"), changeFrequency: "daily", priority: 1 },
    { url: url("/players"), changeFrequency: "weekly", priority: 0.9 },
    { url: url("/venues"), changeFrequency: "weekly", priority: 0.7 },
    { url: url("/compare"), changeFrequency: "monthly", priority: 0.6 },
    { url: url("/methodology"), changeFrequency: "monthly", priority: 0.4 },
    { url: url("/xi"), changeFrequency: "monthly", priority: 0.8 },
    { url: url("/xi/leaderboard"), changeFrequency: "daily", priority: 0.5 },
    { url: url("/auction"), changeFrequency: "monthly", priority: 0.8 },
    ...["IPL", "Test", "ODI", "T20I", "WPL"].flatMap((f) => [
      { url: url(`/players?format=${f}&sort=runs${f === "WPL" ? "&g=w" : ""}`), changeFrequency: "weekly" as const, priority: 0.6 },
      { url: url(`/players?format=${f}&sort=wickets${f === "WPL" ? "&g=w" : ""}`), changeFrequency: "weekly" as const, priority: 0.6 },
    ]),
  ];
  // Players with ten or more matches (thinner pages stay reachable, just not put
  // forward) and every ground. If the API is asleep, the fixed pages still go out.
  const list = await api<Listing>("/sitemap").catch(() => null);
  if (!list) return pages;
  const year = new Date().getFullYear();
  return [
    ...pages,
    ...list.players.map((p) => ({
      url: url(`/players/${p.id}`),
      changeFrequency: (p.last_year && p.last_year >= year - 1 ? "weekly" : "yearly") as "weekly" | "yearly",
      priority: 0.7,
    })),
    ...list.venues.map((v) => ({ url: url(`/venues/${v}`), changeFrequency: "monthly" as const, priority: 0.5 })),
  ];
}
