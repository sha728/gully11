import { ArrowRightIcon, ArrowUpRightIcon, GameControllerIcon, GavelIcon, MagnifyingGlassIcon } from "@phosphor-icons/react/ssr";
import Link from "next/link";
import { Bar, Section } from "@/components/blocks";
import { QuickPlay } from "@/components/quick-play";
import { SearchTrigger } from "@/components/search-palette";
import { Button } from "@/components/ui/button";
import {
  api, displayName, fmt, type PlayerSummary, type Ranks, type SearchResult, type VenueSummary,
} from "@/lib/api";
import { cn } from "@/lib/utils";

// Render on request rather than at build time, so building (CI, deploys) never needs
// a live API. API responses are still cached for an hour in production (lib/api.ts).
export const dynamic = "force-dynamic";

// A few fixed starting points; ids are Cricsheet register ids.
const QUICK = [
  { href: "/players/ba607b88", label: "Virat Kohli" },
  { href: "/players/462411b3", label: "Jasprit Bumrah" },
  { href: "/players/5f547c8b?format=IPL", label: "Rashid Khan" },
  { href: "/venues/wankhede-stadium", label: "Wankhede" },
  { href: "/venues/lord-s", label: "Lord’s" },
];
const MATCHUPS = [
  { href: "/compare?a=ba607b88&b=30a45b23&format=Test", a: "Kohli", b: "Smith", f: "Tests" },
  { href: "/compare?a=a343262c&b=d027ba9f&format=Test", a: "Root", b: "Williamson", f: "Tests" },
  { href: "/compare?a=462411b3&b=5f547c8b&format=IPL", a: "Bumrah", b: "Rashid", f: "IPL" },
  { href: "/compare?a=ba607b88&b=740742ef&format=IPL", a: "Kohli", b: "Rohit", f: "IPL" },
];

// The games dock pinned to the bottom of the home page: every game, one line each.
const GAMES = [
  { href: "/xi", art: "xi", title: "XI Builder", line: "Draft across eras, then play the Greats" },
  { href: "/xi/T20I/draft?daily=1", art: "daily", title: "Today's XI", line: "One draw a day, same for everyone" },
  { href: "/auction", art: "auction", title: "Auction", line: "Outbid friends or bots for a squad" },
  { href: "/auction?mode=squads", art: "season", title: "Season", line: "A real IPL squad, 14 matches and playoffs" },
];

const TEAMS = ["CSK", "MI", "RCB", "KKR", "SRH", "RR", "DC", "PBKS", "GT", "LSG"];

// How a room works, for the "Play with friends" band.
const STEPS = [
  { title: "Host", text: "Pick an auction or skip to the season. Say how many friends are coming.",
    visual: <div className="font-mono text-[11px] text-muted-foreground">Mega · 2026 replay · <span className="text-foreground">Skip to the season</span></div> },
  { title: "Share the code", text: "Friends open the link or type the code. No accounts, no sign-up.",
    visual: <div className="font-mono text-2xl tracking-[0.25em] text-signal">KXRBTA</div> },
  { title: "Pick and play", text: "Everyone takes a franchise. Bots run the rest; the host starts it.",
    visual: (
      <div className="space-y-1 font-mono text-[11px]">
        <div className="flex justify-between"><span>RCB</span><span className="text-signal">you</span></div>
        <div className="flex justify-between"><span>MI</span><span>your friend</span></div>
        <div className="flex justify-between text-muted-foreground"><span>+ 8 more</span><span>bots</span></div>
      </div>
    ) },
];

export default async function Home() {
  const [iplRuns, iplWkts, testRuns, testWkts, grounds] = await Promise.all([
    api<SearchResult>("/players", { format: "IPL", sort: "runs", limit: 5 }),
    api<SearchResult>("/players", { format: "IPL", sort: "wickets", limit: 5 }),
    api<SearchResult>("/players", { format: "Test", sort: "runs", limit: 5 }),
    api<SearchResult>("/players", { format: "Test", sort: "wickets", limit: 5 }),
    api<VenueSummary[]>("/venues", { limit: 6 }),
  ]);
  // Live samples for the feature cards; a card just goes without if a call fails.
  const bumrahRanks = await api<Ranks>("/players/462411b3/ranks", { format: "IPL" }).catch(() => null);
  const bumrah = bumrahRanks?.metrics.filter((m) => m.key === "wins_added_bowl" || m.key === "impact_bowl") ?? null;
  const top = iplRuns.items[0];
  const ticker = [
    ...iplRuns.items.map((p) => `IPL runs · ${displayName(p)} ${fmt(p.runs)}`),
    ...iplWkts.items.map((p) => `IPL wickets · ${displayName(p)} ${fmt(p.wickets)}`),
    ...testRuns.items.map((p) => `Test runs since 2001 · ${displayName(p)} ${fmt(p.runs)}`),
    ...testWkts.items.map((p) => `Test wickets since 2001 · ${displayName(p)} ${fmt(p.wickets)}`),
  ];

  return (
    <div className="space-y-16">
      {/* Hero */}
      <section className="-mt-8 grid grid-cols-1 gap-10 pt-10 lg:grid-cols-[1.25fr_1fr] lg:items-end">
        <div>
          <div className="label mb-4">Stats and games · men&apos;s and women&apos;s cricket · every ball since 2001</div>
          <h1 className="font-display text-[clamp(3rem,8.5vw,7rem)] leading-[0.84] font-black tracking-tight whitespace-nowrap uppercase">
            Every ball.<br />
            Look it up.<br />
            <span className="text-signal">Then play it.</span>
          </h1>
          <p className="mt-6 max-w-lg text-base text-muted-foreground">
            Ten million deliveries turned into player pages, head-to-heads and ground records,
            and into a match engine: draft an XI, run an IPL auction or take a real squad
            through a season, alone or with friends.
          </p>
          <div className="mt-8 flex flex-wrap items-start gap-3">
            <Button asChild size="lg" variant="outline" className="h-11 font-mono uppercase">
              <Link href="/players"><MagnifyingGlassIcon />Explore the stats</Link>
            </Button>
            <QuickPlay />
          </div>
          <div className="mt-5 max-w-xl">
            <SearchTrigger size="lg" />
          </div>
          <div className="mt-4 flex flex-wrap gap-x-4 gap-y-2 font-mono text-xs">
            <span className="text-muted-foreground">Try</span>
            {QUICK.map((q) => (
              <Link key={q.href} href={q.href} className="underline decoration-signal/50 underline-offset-4 hover:decoration-signal">
                {q.label}
              </Link>
            ))}
          </div>
        </div>

        {/* Ground scoreboard: always dark, like the one at the ground */}
        <Link href={`/players/${top.id}?format=IPL`}
          className="group relative block overflow-hidden bg-[oklch(0.17_0.01_150)] p-6 text-[oklch(0.93_0.012_85)] ring-1 ring-black/10">
          <div className="flex items-center justify-between font-mono text-[11px] tracking-widest uppercase opacity-70">
            <span>IPL · most runs</span>
            <span className="flex items-center gap-1.5"><span className="size-1.5 animate-pulse rounded-full bg-[oklch(0.67_0.19_27)]" />2008–2026</span>
          </div>
          <div className="mt-6 font-display text-[clamp(4.5rem,10vw,7.5rem)] leading-none font-black text-[oklch(0.67_0.19_27)] tnum">
            {fmt(top.runs)}
          </div>
          <div className="mt-2 font-display text-3xl font-bold uppercase">{displayName(top)}</div>
          <div className="mt-6 grid grid-cols-3 gap-px bg-white/10 font-mono text-xs">
            {[["Mat", fmt(top.format_matches)], ["Avg", fmt(top.bat_avg, 2)], ["SR", fmt(top.bat_sr, 1)]].map(([k, v]) => (
              <div key={k} className="bg-[oklch(0.17_0.01_150)] py-2">
                <div className="opacity-60">{k}</div>
                <div className="mt-0.5 text-lg tnum">{v}</div>
              </div>
            ))}
          </div>
          <div className="mt-5 space-y-1.5 font-mono text-xs">
            {iplRuns.items.slice(1, 5).map((p, i) => (
              <div key={p.id} className="flex items-baseline gap-3 opacity-80">
                <span className="w-4 opacity-50 tnum">{i + 2}</span>
                <span className="flex-1 truncate">{displayName(p)}</span>
                <span className="tnum">{fmt(p.runs)}</span>
              </div>
            ))}
          </div>
          <ArrowUpRightIcon className="absolute top-6 right-6 size-5 opacity-0 transition-opacity group-hover:opacity-70" />
        </Link>
      </section>

      {/* What's here */}
      <Section n={1} title="What you can do">
        <div className="grid grid-cols-1 gap-px border bg-border sm:grid-cols-2 xl:grid-cols-4">
          <Feature href="/players/462411b3?format=IPL" kicker="Players" title="Every career, ranked"
            line="Seasons, phases, splits, and what each player is worth to a win.">
            {bumrah ? (
              <div className="space-y-2.5">
                <div className="font-mono text-[11px] text-muted-foreground">Jasprit Bumrah · IPL · bowling</div>
                {bumrah.map((m) => <RankLine key={m.key} label={m.label} value={m.value} pct={m.percentile} />)}
              </div>
            ) : null}
          </Feature>
          <Feature href="/xi" kicker="XI Builder" title="Draft across eras"
            line="Spin for a team and an era, fill eleven slots, then play the Greats.">
            <ol className="grid max-w-60 grid-cols-6 gap-1" aria-hidden>
              {Array.from({ length: 11 }, (_, i) => (
                <li key={i} className={cn("grid aspect-square place-items-center border font-mono text-[10px]",
                  i < 4 ? "border-foreground/40 bg-foreground text-background" : "text-muted-foreground")}>{i + 1}</li>
              ))}
            </ol>
          </Feature>
          <Feature href="/auction" kicker="Auction" title="Outbid the room"
            line="A mega auction, or the real 2026 auction replayed, against friends or bots.">
            <div className="border-l-2 border-signal pl-3 font-mono text-[11px]">
              <div className="text-muted-foreground">Abu Dhabi, Dec 2025 · top buy</div>
              <div className="mt-1 text-sm text-foreground">Cameron Green</div>
              <div><span className="text-signal">SOLD</span> · KKR · ₹25.2 cr</div>
            </div>
          </Feature>
          <Feature href="/auction?mode=squads" kicker="Season" title="Skip to the season"
            line="Take a real IPL 2026 squad, pick your XI, play 14 matches and the playoffs.">
            <div className="flex flex-wrap gap-1" aria-hidden>
              {TEAMS.map((t) => (
                <span key={t} className="w-10 bg-foreground py-0.5 text-center font-mono text-[9px] font-bold text-background">{t}</span>
              ))}
            </div>
          </Feature>
        </div>
      </Section>

      {/* Head-to-head band */}
      <section className="relative -mx-4 overflow-hidden bg-signal px-4 py-10 text-signal-foreground sm:-mx-6 sm:px-6">
        <div className="grid grid-cols-1 gap-8 lg:grid-cols-[1fr_1.4fr] lg:items-center">
          <div>
            <div className="font-mono text-xs tracking-widest uppercase opacity-80">Head to head</div>
            <h2 className="mt-2 font-display text-6xl leading-[0.85] font-black uppercase sm:text-7xl">Settle it.</h2>
            <p className="mt-3 max-w-sm text-sm opacity-90">
              Any two players, one format, any span of years, ranked against everyone with 500+ balls.
            </p>
          </div>
          <div className="grid grid-cols-1 gap-px bg-signal-foreground/20 sm:grid-cols-2">
            {MATCHUPS.map((m) => (
              <Link key={m.href} href={m.href} className="group flex items-center justify-between bg-signal px-4 py-4 hover:bg-[color-mix(in_oklch,var(--signal),black_12%)]">
                <span className="font-display text-2xl font-extrabold whitespace-nowrap uppercase xl:text-3xl">
                  {m.a} <span className="opacity-60">v</span> {m.b}
                </span>
                <span className="flex items-center gap-2 font-mono text-[11px] uppercase opacity-80">
                  {m.f}<ArrowRightIcon className="size-3.5 transition-transform group-hover:translate-x-0.5" />
                </span>
              </Link>
            ))}
          </div>
        </div>
      </section>
      {/* With friends */}
      <section className="grid grid-cols-1 gap-10 border-y py-10 lg:grid-cols-[1fr_1.6fr] lg:items-center">
        <div>
          <div className="label mb-2"><span className="text-signal">02</span> · Play with friends</div>
          <h2 className="font-display text-5xl leading-[0.9] font-black uppercase sm:text-6xl">One code.<br />Ten franchises.</h2>
          <p className="mt-4 max-w-sm text-sm text-muted-foreground">
            Auctions and seasons are rooms. Share the code and everyone runs their own team; whatever&apos;s
            left goes to bots that bid and pick by need. Every match is played ball by ball.
          </p>
          <div className="mt-6 flex flex-wrap items-start gap-3">
            <Button asChild size="lg" className="h-11 font-mono uppercase">
              <Link href="/auction"><GavelIcon weight="fill" />Host a room</Link>
            </Button>
            <QuickPlay label="Skip to the season" variant="outline" />
          </div>
        </div>
        <ol className="grid grid-cols-1 gap-px bg-border sm:grid-cols-3">
          {STEPS.map((step, i) => (
            <li key={step.title} className="bg-card p-5">
              <div className="font-display text-4xl font-black text-muted-foreground tnum">{i + 1}</div>
              <div className="mt-3 font-display text-xl font-bold uppercase">{step.title}</div>
              <p className="mt-1 text-sm text-muted-foreground">{step.text}</p>
              <div className="mt-4">{step.visual}</div>
            </li>
          ))}
        </ol>
      </section>

      {/* Ticker */}
      <div className="-mx-4 overflow-hidden border-y bg-card py-2.5 sm:-mx-6" aria-label="Leaders">
        <div className="ticker-track flex w-max gap-10 font-mono text-xs whitespace-nowrap">
          {[...ticker, ...ticker].map((t, i) => (
            <span key={i} className="flex items-center gap-10">
              <span>{t}</span><span className="text-signal">●</span>
            </span>
          ))}
        </div>
      </div>

      {/* Leaderboards */}
      <div className="grid grid-cols-1 gap-12 md:grid-cols-2 xl:grid-cols-4">
        <Leaders n={3} title="IPL wickets" rows={iplWkts.items} value={(p) => fmt(p.wickets)} unit="wkts" format="IPL" more="/players?format=IPL" />
        <Leaders n={4} title="Test runs" rows={testRuns.items} value={(p) => fmt(p.runs)} unit="runs" format="Test" more="/players?format=Test" />
        <Leaders n={5} title="Test wickets" rows={testWkts.items} value={(p) => fmt(p.wickets)} unit="wkts" format="Test" more="/players?format=Test" />
        <Section n={6} title="Busiest grounds">
          <ol className="divide-y border-y">
            {grounds.slice(0, 5).map((v, i) => (
              <li key={v.id}>
                <Link href={`/venues/${v.id}`} className="group flex items-baseline gap-3 py-2.5">
                  <span className="w-5 font-display text-xl font-bold text-muted-foreground tnum">{i + 1}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium group-hover:text-signal">{v.name}</span>
                    <span className="label normal-case tracking-normal">{v.city}</span>
                  </span>
                  <span className="font-mono text-sm tnum">{fmt(v.matches)}</span>
                </Link>
              </li>
            ))}
          </ol>
          <Link href="/venues" className="mt-3 inline-flex items-center gap-1 font-mono text-xs text-muted-foreground hover:text-foreground">
            All grounds <ArrowRightIcon className="size-3" />
          </Link>
        </Section>
      </div>

      <GamesDock />
    </div>
  );
}

/** Pinned to the bottom while the home page scrolls; settles above the site footer. */
function GamesDock() {
  return (
    <nav aria-label="Games"
      className="sticky bottom-0 z-30 -mx-4 flex items-stretch border-t bg-background/90 pb-[env(safe-area-inset-bottom)] backdrop-blur supports-[backdrop-filter]:bg-background/75 sm:-mx-6">
      <div className="hidden items-center gap-2 border-r px-4 font-mono text-[11px] tracking-widest text-signal uppercase sm:flex sm:px-6">
        <GameControllerIcon weight="fill" className="size-4" />Play
      </div>
      <ul className="flex min-w-0 flex-1 snap-x overflow-x-auto [scrollbar-width:none]">
        {GAMES.map((g) => (
          <li key={g.href} className="min-w-52 flex-1 snap-start border-r last:border-r-0">
            <Link href={g.href} className="group flex h-full items-center gap-3 px-3 py-2 transition-colors hover:bg-accent sm:px-4">
              {/* eslint-disable-next-line @next/next/no-img-element -- tiny fixed-size render */}
              <img src={`/art/games/${g.art}-160.webp`} alt="" width={44} height={44}
                className="size-11 shrink-0 transition-transform duration-300 group-hover:-translate-y-0.5 group-hover:rotate-[-4deg]" />
              <span className="min-w-0 flex-1">
                <span className="flex items-center justify-between gap-2 font-display text-lg leading-tight font-bold uppercase group-hover:text-signal">
                  {g.title}<ArrowRightIcon className="size-3.5 shrink-0 transition-transform group-hover:translate-x-0.5" />
                </span>
                <span className="block truncate text-xs text-muted-foreground">{g.line}</span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

function Leaders({ n, title, rows, value, unit, format, more }: {
  n: number; title: string; rows: PlayerSummary[]; value: (p: PlayerSummary) => string;
  unit: string; format: string; more: string;
}) {
  return (
    <Section n={n} title={title}>
      <ol className="divide-y border-y">
        {rows.map((p, i) => (
          <li key={p.id}>
            <Link href={`/players/${p.id}?format=${format}`} className="group flex items-baseline gap-3 py-2.5">
              <span className="w-5 font-display text-xl font-bold text-muted-foreground tnum">{i + 1}</span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium group-hover:text-signal">{displayName(p)}</span>
                <span className="label normal-case tracking-normal">{p.country ?? "—"}</span>
              </span>
              <span className="font-mono text-sm tnum">{value(p)}<span className="ml-1 text-[10px] text-muted-foreground">{unit}</span></span>
            </Link>
          </li>
        ))}
      </ol>
      <Link href={more} className="mt-3 inline-flex items-center gap-1 font-mono text-xs text-muted-foreground hover:text-foreground">
        Everyone <ArrowRightIcon className="size-3" />
      </Link>
    </Section>
  );
}

/** One of the five ways in: a live sample of the feature, then what it is. */
function Feature({ href, kicker, title, line, children }: {
  href: string; kicker: string; title: string; line: string; children: React.ReactNode;
}) {
  return (
    <Link href={href} className="group flex flex-col justify-between gap-6 bg-card p-5 transition-colors hover:bg-accent">
      <div className="min-h-24">{children}</div>
      <div>
        <div className="label">{kicker}</div>
        <div className="mt-1 flex items-center justify-between gap-2 font-display text-2xl leading-none font-bold uppercase">
          {title}<ArrowRightIcon className="size-4 shrink-0 transition-transform group-hover:translate-x-0.5" />
        </div>
        <p className="mt-2 text-sm text-muted-foreground">{line}</p>
      </div>
    </Link>
  );
}

function RankLine({ label, value, pct }: { label: string; value: number | null; pct: number | null }) {
  const top = pct == null ? null : Math.max(1, Math.round(100 - pct));
  return (
    <div>
      <div className="mb-1 flex justify-between font-mono text-[11px] tnum">
        <span>{label}</span>
        <span>{value == null ? "–" : `${value > 0 ? "+" : ""}${fmt(value, 2)}`}
          {top != null && <span className="ml-2 text-signal">top {top}%</span>}</span>
      </div>
      <Bar value={pct ?? 0} />
    </div>
  );
}
