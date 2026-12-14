import { PageSide } from "@/components/gender-switch";
import type { Metadata } from "next";
import { jsonLd, pageMeta, SITE_URL } from "@/lib/site";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Bar, FormatTabs, Nothing, PageHeader, Scoreboard, Section } from "@/components/blocks";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import {
  api, displayName, fmt, FORMAT_LABEL, FORMATS, formatsFor, genderOf, mainFormat, NotFound, overs, type Format, type VenuePage,
} from "@/lib/api";
import { siteGender } from "@/lib/gender";

type Props = { params: Promise<{ id: string }>; searchParams: Promise<{ format?: string; g?: string }> };

async function load(id: string, format?: Format): Promise<VenuePage> {
  try {
    return await api<VenuePage>(`/venues/${encodeURIComponent(id)}`, { format });
  } catch (e) {
    if (e instanceof NotFound) notFound();
    throw e;
  }
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const v = await load((await params).id);
  const { name, city, matches, first_match, last_match } = v.venue;
  const where = city && !name.includes(city) ? `${name}, ${city}` : name;
  const formats = v.formats.filter((f) => f.format !== "T20" && f.format !== "W-T20").map((f) => FORMAT_LABEL[f.format]).filter((x, i, all) => all.indexOf(x) === i);
  return pageMeta({
    title: `${where}: records, average scores and stats`,
    description: `${fmt(matches)} matches at ${where} since ${first_match.slice(0, 4)}${formats.length ? ` (${formats.join(", ")})` : ""}: average first-innings score, how often chasing wins, the toss, and the leading batters and bowlers. Last match ${last_match.slice(0, 4)}.`,
    path: `/venues/${(await params).id}`,
    ownImage: true,
  });
}

const th = "label h-9";

export default async function VenueView({ params, searchParams }: Props) {
  const { id } = await params;
  const sp = await searchParams;
  const base = await load(id);
  // Tabs for the side the switch is on (or the one the linked format belongs to); a
  // ground that has only hosted the other side shows that instead.
  const asked = FORMATS.includes(sp.format as Format) ? (sp.format as Format) : undefined;
  const gender = asked ? genderOf(asked) : await siteGender(sp.g);
  const played = FORMATS.filter((f) => base.formats.some((x) => x.format === f));
  const mine = played.filter((f) => formatsFor(gender).includes(f));
  const available = mine.length ? mine : played;
  const busiest = mainFormat(base.formats.filter((x) => available.includes(x.format)));
  const format = available.includes(sp.format as Format) ? (sp.format as Format) : busiest;
  const page = format ? await load(id, format) : base;
  const cur = page.formats.find((f) => f.format === format);
  const { venue } = page;
  const recentDelta = cur?.avg_first_innings && cur.avg_first_innings_recent
    ? cur.avg_first_innings_recent - cur.avg_first_innings : null;

  return (
    <div className="space-y-12">
      {format && <PageSide gender={genderOf(format)} />}
      <script type="application/ld+json" dangerouslySetInnerHTML={jsonLd({
        "@context": "https://schema.org",
        "@type": "StadiumOrArena",
        name: venue.name,
        url: `${SITE_URL}/venues/${id}`,
        ...(venue.city ? { address: { "@type": "PostalAddress", addressLocality: venue.city } } : {}),
        sport: "Cricket",
      })} />
      <div>
        <PageHeader
          kicker={[venue.city, `${fmt(venue.matches)} matches`, `${venue.first_match.slice(0, 4)}–${venue.last_match.slice(0, 4)}`].filter(Boolean).join(" · ")}
          title={venue.name}
          className="mb-0"
        />
        {available.length > 0 && (
          <FormatTabs formats={available} active={format} hrefFor={(f) => `/venues/${venue.id}?format=${f}`} className="mt-6" />
        )}
      </div>

      {cur && (
        <div className="space-y-6">
          <Scoreboard items={[
            { label: "Matches", value: fmt(cur.matches), hint: `${cur.first_year}–${cur.last_year}` },
            { label: "Avg 1st innings", value: fmt(cur.avg_first_innings, 0), emphasis: true,
              hint: cur.avg_first_innings_recent != null
                ? `${fmt(cur.avg_first_innings_recent, 0)} lately (${recentDelta! >= 0 ? "+" : ""}${fmt(recentDelta, 0)})` : undefined },
            ...(cur.chasing_win_pct != null ? [{ label: "Chasing wins", value: `${fmt(cur.chasing_win_pct, 0)}%` }] : []),
            { label: "Toss winner wins", value: `${fmt(cur.toss_winner_wins_pct, 0)}%`, hint: `${fmt(cur.toss_choose_field_pct, 0)}% chose to field` },
            { label: "Highest total", value: fmt(cur.highest_total) },
            { label: "Lowest all out", value: fmt(cur.lowest_all_out_first_innings), hint: "batting first" },
          ]} />
          {cur.chasing_win_pct != null && (
            <div>
              <div className="mb-1.5 flex justify-between font-mono text-[11px] uppercase">
                <span>Batting first {fmt(100 - cur.chasing_win_pct, 0)}%</span>
                <span className="text-signal">Chasing {fmt(cur.chasing_win_pct, 0)}%</span>
              </div>
              <Bar value={cur.chasing_win_pct} className="h-2.5 [&>div]:ml-auto" />
            </div>
          )}
        </div>
      )}

      <div className="grid grid-cols-1 gap-12 lg:grid-cols-2">
        <Section n={1} title="Most runs here" aside={format && FORMAT_LABEL[format]}>
          {page.top_batters.length ? (
            <div className="border-y">
              <Table>
                <TableHeader>
                  <TableRow className="hover:bg-transparent">
                    <TableHead className={th}>#</TableHead>
                    <TableHead className={th}>Player</TableHead>
                    {["Inns", "Runs", "HS", "Avg", "SR"].map((h) => <TableHead key={h} className={`${th} text-right`}>{h}</TableHead>)}
                  </TableRow>
                </TableHeader>
                <TableBody className="font-mono tnum">
                  {page.top_batters.map((p, i) => (
                    <TableRow key={p.id}>
                      <TableCell className="text-muted-foreground">{i + 1}</TableCell>
                      <TableCell className="font-sans"><Link href={`/players/${p.id}?format=${p.format}`} className="font-medium hover:text-signal">{displayName(p)}</Link></TableCell>
                      <TableCell className="text-right">{p.bat_innings}</TableCell>
                      <TableCell className="text-right font-semibold">{fmt(p.runs)}</TableCell>
                      <TableCell className="text-right">{p.highest ?? "–"}</TableCell>
                      <TableCell className="text-right">{fmt(p.bat_avg, 2)}</TableCell>
                      <TableCell className="text-right">{fmt(p.bat_sr, 1)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          ) : <Nothing title="No batting yet" />}
        </Section>
        <Section n={2} title="Most wickets here" aside={format && FORMAT_LABEL[format]}>
          {page.top_bowlers.length ? (
            <div className="border-y">
              <Table>
                <TableHeader>
                  <TableRow className="hover:bg-transparent">
                    <TableHead className={th}>#</TableHead>
                    <TableHead className={th}>Player</TableHead>
                    {["Overs", "Wkts", "Runs", "Econ"].map((h) => <TableHead key={h} className={`${th} text-right`}>{h}</TableHead>)}
                  </TableRow>
                </TableHeader>
                <TableBody className="font-mono tnum">
                  {page.top_bowlers.map((p, i) => (
                    <TableRow key={p.id}>
                      <TableCell className="text-muted-foreground">{i + 1}</TableCell>
                      <TableCell className="font-sans"><Link href={`/players/${p.id}?format=${p.format}`} className="font-medium hover:text-signal">{displayName(p)}</Link></TableCell>
                      <TableCell className="text-right">{overs(p.balls_bowled)}</TableCell>
                      <TableCell className="text-right font-semibold">{p.wickets}</TableCell>
                      <TableCell className="text-right">{fmt(p.runs_conceded)}</TableCell>
                      <TableCell className="text-right">{fmt(p.bowl_econ, 2)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          ) : <Nothing title="No bowling yet" />}
        </Section>
      </div>

      <p className="font-mono text-[11px] text-muted-foreground">
        Averages and chasing figures use uninterrupted matches only (no rain-rule results). Pace v spin shares arrive once bowling styles are in.
      </p>
    </div>
  );
}
