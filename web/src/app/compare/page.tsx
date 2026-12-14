import type { Metadata } from "next";
import { pageMeta } from "@/lib/site";
import Link from "next/link";
import { Bar, Nothing, PageHeader, Section } from "@/components/blocks";
import { CompareRadar } from "@/components/charts";
import { ComparePicker } from "@/components/compare-picker";
import { MeetingCard } from "@/components/head-to-head";
import { ImpactNote, SplitCompare } from "@/components/splits";
import { siteGender } from "@/lib/gender";
import { parText, SPLIT_LABEL } from "@/components/matchups";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import {
  api, defaultFormat, displayName, FAMILY, fmt, FORMAT_LABEL, FORMATS, IMPACT_KEYS, NotFound, overs,
  type Comparison, type Format, type HeadToHead, type Matchup, type PlayerProfile, type Splits,
} from "@/lib/api";
import { cn } from "@/lib/utils";


type SP = Promise<{ g?: string; a?: string; b?: string; format?: string; from?: string; to?: string }>;
type CP = Comparison["players"][number];

async function who(id?: string): Promise<{ id: string; name: string } | null> {
  if (!id) return null;
  try {
    const p = await api<PlayerProfile>(`/players/${encodeURIComponent(id)}`, { format: "Test" });
    return { id, name: displayName(p.player) };
  } catch (e) {
    if (e instanceof NotFound) return null;
    throw e;
  }
}

// Two players named: a page about that pair, canonical with the format, without the
// year range (a filter on the same page). No pair: the tool itself.
export async function generateMetadata({ searchParams }: { searchParams: SP }): Promise<Metadata> {
  const sp = await searchParams;
  const [a, b] = await Promise.all([who(sp.a), who(sp.b)]).catch(() => [null, null]);
  if (!a || !b) {
    return pageMeta({
      title: "Head to head: compare two cricketers",
      description: "Put any two players side by side: careers, seasons, phases, against pace and spin, and every ball one bowled to the other.",
      path: "/compare",
    });
  }
  const f = FORMATS.includes(sp.format as Format) ? (sp.format as Format) : undefined;
  const q = new URLSearchParams({ a: a.id, b: b.id, ...(f ? { format: f } : {}) });
  return pageMeta({
    title: `${a.name} vs ${b.name}${f ? ` in ${FORMAT_LABEL[f]}` : ""}: head to head`,
    description: `${a.name} and ${b.name} side by side: career numbers, season by season, phases, and every ball one bowled to the other.`,
    path: `/compare?${q}`,
  });
}

export default async function ComparePage({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams;
  // A format in the link wins; otherwise the Men / Women switch picks the default.
  const format: Format = FORMATS.includes(sp.format as Format)
    ? (sp.format as Format) : defaultFormat(await siteGender(sp.g));
  const from = /^\d{4}$/.test(sp.from ?? "") ? Number(sp.from) : undefined;
  const to = /^\d{4}$/.test(sp.to ?? "") ? Number(sp.to) : undefined;

  let cmp: Comparison | null = null;
  let h2h: HeadToHead | null = null;
  let splits: [Splits, Splits] | null = null;
  let error: string | null = null;
  if (sp.a && sp.b) {
    try {
      let sa: Splits | null, sb: Splits | null;
      [cmp, h2h, sa, sb] = await Promise.all([
        api<Comparison>("/compare", { a: sp.a, b: sp.b, format, from_year: from, to_year: to }),
        api<HeadToHead>("/h2h", { a: sp.a, b: sp.b, format }),
        api<Splits>(`/players/${encodeURIComponent(sp.a)}/splits`, { format }).catch(() => null),
        api<Splits>(`/players/${encodeURIComponent(sp.b)}/splits`, { format }).catch(() => null),
      ]);
      splits = sa && sb ? [sa, sb] : null;
    } catch (e) {
      error = e instanceof NotFound ? "One of those players isn’t in the records." : "Couldn’t load that comparison.";
    }
  }
  const [a, b] = cmp
    ? cmp.players.map((p) => ({ id: p.id, name: displayName(p) }))
    : await Promise.all([who(sp.a), who(sp.b)]);

  return (
    <div className="space-y-10">
      <PageHeader
        kicker="Same format · same years · percentiles vs everyone with 500+ balls"
        title={a && b ? <>{a.name} <span className="text-muted-foreground">v</span> <span className="text-chart-2">{b.name}</span></> : "Head to head"}
      />
      <ComparePicker key={`${a?.id}-${b?.id}-${format}-${from}-${to}`} a={a} b={b} format={format} from={from} to={to} />
      {error && <Nothing title="Hmm">{error}</Nothing>}
      {!cmp && !error && <Nothing title="Pick two players">Search above, then pick a format.</Nothing>}
      {cmp && <Result cmp={cmp} h2h={h2h} splits={splits} />}
    </div>
  );
}

type Side = "bat" | "bowl";

function sidesOf(p: CP): Set<Side> {
  return new Set<Side>(p.role === "BOWL" ? ["bowl"] : p.role === "AR" ? ["bat", "bowl"] : ["bat"]);
}

function Result({ cmp, h2h, splits }: { cmp: Comparison; h2h: HeadToHead | null; splits: [Splits, Splits] | null }) {
  const [A, B] = cmp.players;
  const range = cmp.from_year || cmp.to_year ? `${cmp.from_year ?? "start"}–${cmp.to_year ?? "now"}` : "career";
  const empty = [A, B].filter((p) => !p.totals.matches);
  // Judge each player on what they do: batters on batting, bowlers on bowling, all-rounders on both.
  // Two players are compared on the sides they share; a batter against a bowler has none, so show both.
  const shared = [...sidesOf(A)].filter((s) => sidesOf(B).has(s));
  const sides = new Set<Side>(shared.length ? shared : ["bat", "bowl"]);
  const all = A.metrics.map((m, i) => ({ m, mb: B.metrics[i] })).filter(({ m }) => sides.has(m.side));
  // Plain stats feed the shape and "where each one wins"; the game-state ones get their own section.
  const rows = all.filter(({ m }) => !IMPACT_KEYS.has(m.key));
  const impact = all.filter(({ m }) => IMPACT_KEYS.has(m.key));
  const n = { h2h: 3 + (impact.length ? 1 : 0) };
  const nMu = n.h2h + (h2h ? 1 : 0);
  const nSplits = nMu + (FAMILY[cmp.format] ? 1 : 0);
  const nTotals = nSplits + (splits ? 1 : 0);
  const radar = rows.map(({ m, mb }) => ({ label: m.label, a: m.percentile, b: mb.percentile }));

  const totals = ([
    ["Matches", (p) => fmt(p.totals.matches), (p) => p.totals.matches, null],
    ["Runs", (p) => fmt(p.totals.runs), (p) => p.totals.runs, "bat"],
    ["100s / 50s", (p) => `${p.totals.hundreds} / ${p.totals.fifties}`, (p) => p.totals.hundreds * 2 + p.totals.fifties, "bat"],
    ["Overs", (p) => overs(p.totals.balls_bowled), (p) => p.totals.balls_bowled, "bowl"],
    ["Wickets", (p) => fmt(p.totals.wickets), (p) => p.totals.wickets, "bowl"],
    ["Catches", (p) => fmt(p.totals.catches), (p) => p.totals.catches, null],
  ] as [string, (p: CP) => string, (p: CP) => number, Side | null][]).filter(([, , , s]) => !s || sides.has(s));

  return (
    <div className="space-y-10">
      {empty.length > 0 && (
        <Nothing title="Missing innings">
          {empty.map((p) => displayName(p)).join(" and ")} played no {FORMAT_LABEL[cmp.format]} matches in that span.
        </Nothing>
      )}

      <div className="grid grid-cols-1 gap-12 lg:grid-cols-[1fr_1.15fr]">
        <Section n={1} title="Percentile shape" aside={`${FORMAT_LABEL[cmp.format]} · ${range}`}>
          <CompareRadar data={radar} nameA={displayName(A)} nameB={displayName(B)} />
        </Section>

        <Section n={2} title="Where each one wins">
          <div className="space-y-4">
            {rows.map(({ m, mb }) => <MetricPair key={m.key} m={m} mb={mb} />)}
          </div>
          <p className="mt-4 font-mono text-[11px] text-muted-foreground">
            ↓ lower is better. Bars show percentile among qualified players. * fewer than {cmp.min_sample_to_rank} balls: shown, not ranked.
          </p>
        </Section>
      </div>

      {impact.length > 0 && (
        <Section n={3} title="Match impact" aside={`${FORMAT_LABEL[cmp.format]} · ${range}`}>
          <div className="grid grid-cols-1 gap-x-12 gap-y-4 md:grid-cols-2">
            {impact.map(({ m, mb }) => <MetricPair key={m.key} m={m} mb={mb} signed
              label={`${m.label} · ${m.side === "bat" ? "batting" : "bowling"}`} />)}
          </div>
          <ImpactNote />
        </Section>
      )}

      {h2h && (
        <Section n={n.h2h} title="Against each other" aside={`${FORMAT_LABEL[cmp.format]} · every ball they met · career`}>
          {/* Only the way round that happened: a batter v a bowler is one contest.
              Two all-rounders who bowled at each other get both. */}
          {h2h.a_bats || h2h.b_bats ? (
            <div className={cn("grid grid-cols-1 gap-px", h2h.a_bats && h2h.b_bats && "sm:grid-cols-2")}>
              {h2h.a_bats && <MeetingCard m={h2h.a_bats} batter={displayName(A)} bowler={displayName(B)} tone="a" />}
              {h2h.b_bats && <MeetingCard m={h2h.b_bats} batter={displayName(B)} bowler={displayName(A)} tone="b" />}
            </div>
          ) : (
            <p className="border bg-card p-4 text-sm text-muted-foreground sm:p-5">
              They haven&apos;t faced each other in {FORMAT_LABEL[cmp.format]} cricket, or not for a full over&apos;s worth of balls.
            </p>
          )}
          <p className="mt-2 font-mono text-[11px] text-muted-foreground">
            Runs off the bat. Outs are wickets credited to the bowler, so run outs don&apos;t count.
            {cmp.format === "T20" ? " All T20 cricket: IPL, T20Is and the other leagues together." : ""}
            {cmp.format === "W-T20" ? " All women's T20 cricket: WPL, T20Is and the other leagues together." : ""}
          </p>
        </Section>
      )}

      <MatchupCompare n={nMu} cmp={cmp} sides={sides} A={A} B={B} />

      {splits && (
        <Section n={nSplits} title="Splits, side by side"
          aside={`${FORMAT_LABEL[cmp.format]} · career`}>
          <SplitCompare a={splits[0]} b={splits[1]} nameA={displayName(A)} nameB={displayName(B)}
            sides={(["bat", "bowl"] as const).filter((s) => sides.has(s))} isTest={cmp.format === "Test"} />
        </Section>
      )}

      <Section n={nTotals} title="Totals">
        <div className="border-y">
          <Table>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead className="label h-9" />
                <TableHead className="label h-9 text-right">
                  <Link href={`/players/${A.id}?format=${cmp.format}`} className="text-chart-1 hover:underline">{displayName(A)}</Link>
                </TableHead>
                <TableHead className="label h-9 text-right">
                  <Link href={`/players/${B.id}?format=${cmp.format}`} className="text-chart-2 hover:underline">{displayName(B)}</Link>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody className="font-mono tnum">
              {totals.map(([label, show, raw]) => {
                const w = raw(A) === raw(B) ? null : raw(A) > raw(B) ? "a" : "b";
                return (
                  <TableRow key={label}>
                    <TableCell className="font-sans text-muted-foreground">{label}</TableCell>
                    <TableCell className={cn("text-right", w === "a" && "font-bold")}>{show(A)}</TableCell>
                    <TableCell className={cn("text-right", w === "b" && "font-bold")}>{show(B)}</TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
      </Section>
    </div>
  );
}


/** Career against pace and spin (batting) and each hand (bowling), side by side. */
function MatchupCompare({ n, cmp, sides, A, B }: { n: number; cmp: Comparison; sides: Set<Side>; A: CP; B: CP }) {
  const fam = FAMILY[cmp.format];
  if (!fam) return null;  // no matchup data for women's cricket yet
  const pick = (p: CP, role: Side, split: string) => p.matchups?.find((m) => m.role === role && m.split === split);
  const rows: { label: string; role: Side; split: string; get: (m: Matchup) => number | null; digits: number; higher: boolean }[] = [];
  if (sides.has("bat")) {
    for (const split of ["pace", "spin"]) {
      rows.push({ label: `Average ${SPLIT_LABEL[split as Matchup["split"]]}`, role: "bat", split, get: (m) => m.average, digits: 1, higher: true });
      rows.push({ label: `Strike rate ${SPLIT_LABEL[split as Matchup["split"]]}`, role: "bat", split, get: (m) => m.strike_rate, digits: 1, higher: true });
    }
  }
  if (sides.has("bowl")) {
    for (const split of ["L", "R"]) {
      rows.push({ label: `Economy ${SPLIT_LABEL[split as Matchup["split"]]}`, role: "bowl", split, get: (m) => m.economy, digits: 2, higher: false });
      rows.push({ label: `Balls/wkt ${SPLIT_LABEL[split as Matchup["split"]]}`, role: "bowl", split, get: (m) => m.strike_rate, digits: 1, higher: false });
    }
  }
  const shown = rows.filter((r) => pick(A, r.role, r.split) || pick(B, r.role, r.split));
  if (!shown.length) return null;
  const cell = (m: Matchup | undefined, r: (typeof rows)[number]) =>
    !m ? "–" : `${fmt(r.get(m), r.digits)}${m.small_sample ? "*" : ""}`;
  return (
    <Section n={n} title="Against pace, spin and each hand" aside={`career · ${fam === "T20" ? "all T20 cricket" : fam}`}>
      <div className="border-y">
        <Table>
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              <TableHead className="label h-9" />
              <TableHead className="label h-9 text-right text-chart-1">{displayName(A)}</TableHead>
              <TableHead className="label h-9 text-right text-chart-2">{displayName(B)}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody className="font-mono tnum">
            {shown.map((r) => {
              const a = pick(A, r.role, r.split), b = pick(B, r.role, r.split);
              const va = a && !a.small_sample ? r.get(a) : null, vb = b && !b.small_sample ? r.get(b) : null;
              const w = va == null || vb == null || va === vb ? null : (va > vb) === r.higher ? "a" : "b";
              return (
                <TableRow key={r.label}>
                  <TableCell className="font-sans text-muted-foreground">{r.label}{!r.higher && " ↓"}</TableCell>
                  <TableCell className={cn("text-right", w === "a" && "font-bold")} title={a ? `${parText(a.runs_vs_par)} runs v par` : undefined}>{cell(a, r)}</TableCell>
                  <TableCell className={cn("text-right", w === "b" && "font-bold")} title={b ? `${parText(b.runs_vs_par)} runs v par` : undefined}>{cell(b, r)}</TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </div>
      <p className="mt-2 font-mono text-[11px] text-muted-foreground">↓ lower is better. * fewer than 120 balls: shown, not compared.</p>
    </Section>
  );
}

type M = CP["metrics"][number];

/** One stat for both players: figures either side, percentile bars growing outward. */
function MetricPair({ m, mb, label, signed = false }: { m: M; mb: M; label?: string; signed?: boolean }) {
  // Only call a winner when both have enough balls to be ranked.
  const better = m.qualified && mb.qualified && m.value != null && mb.value != null && m.value !== mb.value
    ? ((m.value > mb.value) === m.higher_is_better ? "a" : "b") : null;
  const shown = (x: typeof m) => x.value == null ? "–"
    : `${signed && x.value > 0 ? "+" : ""}${fmt(x.value, 2)}${x.qualified ? "" : "*"}`;
  return (
    <div>
      <div className="mb-1.5 flex items-baseline justify-between gap-3 text-sm">
        <span className={cn("font-mono tnum", better === "a" ? "font-bold text-chart-1" : "text-muted-foreground")}>
          {shown(m)}
        </span>
        <span className="label text-center">{label ?? m.label}{!m.higher_is_better && " ↓"}</span>
        <span className={cn("font-mono tnum", better === "b" ? "font-bold text-chart-2" : "text-muted-foreground")}>
          {shown(mb)}
        </span>
      </div>
      {/* percentile bars grow outward from the middle */}
      <div className="grid grid-cols-2 gap-1">
        <Bar value={m.percentile ?? 0} tone="a" className="[&>div]:ml-auto" />
        <Bar value={mb.percentile ?? 0} tone="b" />
      </div>
      <div className="mt-1 flex justify-between font-mono text-[10px] text-muted-foreground">
        <span>{m.percentile != null ? `p${Math.round(m.percentile)}` : ""}</span>
        <span>{mb.percentile != null ? `p${Math.round(mb.percentile)}` : ""}</span>
      </div>
    </div>
  );
}
