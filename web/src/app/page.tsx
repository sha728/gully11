import { ArrowRightIcon, GavelIcon, MagnifyingGlassIcon } from "@phosphor-icons/react/ssr";
import { cookies } from "next/headers";
import type { Metadata } from "next";
import Link from "next/link";
import { Section } from "@/components/blocks";
import { GamesDock } from "@/components/games-dock";
import { QuickPlay } from "@/components/quick-play";
import { SearchTrigger } from "@/components/search-palette";
import { type Board, Scoreboard } from "@/components/scoreboard";
import { Button } from "@/components/ui/button";
import {
  api, displayName, fmt, type Format, type Gender, type SearchResult, type VenueSummary,
} from "@/lib/api";
import { jsonLd, pageMeta, SITE_NAME, SITE_URL } from "@/lib/site";

export const metadata: Metadata = {
  ...pageMeta({
    title: "Selector XI — cricket stats, ball by ball, and games",
    description:
      "Ball-by-ball cricket stats since 2001 for Tests, ODIs, T20Is, the IPL and women's cricket: player pages, " +
      "head-to-heads and ground records. Then draft an XI across eras, run an IPL auction or play a season.",
    path: "/",
  }),
  // The home page's title stands alone, without the "— Selector XI" suffix.
  title: { absolute: "Selector XI — cricket stats, ball by ball, and games" },
};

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

// What each game asks of you, in order. Numbers follow the rules in the API
// (xi/service.py, auction/rules.json, season/).
const HOW = [
  { kicker: "XI Builder", title: "Draft across eras", art: "xi", href: "/xi", cta: "Draft an XI",
    line: "Build one XI from any era, then take on the all-time Greats.",
    steps: [
      "Pick Tests, ODIs, T20Is or the IPL. Each spin lands on an era and a nation (a franchise in the IPL).",
      "Take up to four players from a spin, or pass. Eleven spins fill eleven batting slots; the keeper bats in the top six.",
      "Play a five-match series against the Greats, ball by ball. In T20s you can captain it yourself.",
    ],
    note: "Today's XI: the same draw for everyone each day, with a leaderboard." },
  { kicker: "Auction", title: "Outbid the room", art: "auction", href: "/auction", cta: "Host an auction",
    line: "Build a squad against friends, bots or both, with real IPL rules.",
    steps: [
      "Host a mega auction or replay the real 2026 one. Friends join with a six-letter code.",
      "Bid live: ₹120 crore each in a mega auction, the real purses in the replay. Squads of 18 to 25, eight overseas at most; bots run every franchise nobody took.",
      "Take the squad you built into a full season.",
    ] },
  { kicker: "Season", title: "Skip to the season", art: "season", href: "/auction?mode=squads", cta: "Play a season",
    line: "No auction: take a real IPL 2026 squad straight into the league.",
    steps: [
      "Pick a franchise and its real squad.",
      "Name your XI, captain and Impact Player before each match.",
      "Play the league and the playoffs: watch your matches live ball by ball, or skip ahead to the table.",
    ] },
];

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
  // The scoreboard follows the Men / Women switch (its cookie); the rest stays men's for now.
  const gender: Gender = (await cookies()).get("gully_g")?.value === "w" ? "female" : "male";
  const [iplRuns, iplWkts, testRuns, testWkts, grounds] = await Promise.all([
    api<SearchResult>("/players", { format: "IPL", sort: "runs", limit: 5 }),
    api<SearchResult>("/players", { format: "IPL", sort: "wickets", limit: 5 }),
    api<SearchResult>("/players", { format: "Test", sort: "runs", limit: 5 }),
    api<SearchResult>("/players", { format: "Test", sort: "wickets", limit: 5 }),
    api<VenueSummary[]>("/venues", { limit: 6 }),
  ]);
  const boards = await scoreboards(gender, { IPL: [iplRuns, iplWkts], Test: [testRuns, testWkts] });

  return (
    <div className="space-y-16">
      {/* The site and its search, so a search engine can offer a search box under the result. */}
      <script type="application/ld+json" dangerouslySetInnerHTML={jsonLd({
        "@context": "https://schema.org",
        "@type": "WebSite",
        name: SITE_NAME,
        url: `${SITE_URL}/`,
        potentialAction: {
          "@type": "SearchAction",
          target: { "@type": "EntryPoint", urlTemplate: `${SITE_URL}/players?q={search_term_string}` },
          "query-input": "required name=search_term_string",
        },
      })} />
      {/* Hero */}
      <section className="-mt-8 grid grid-cols-1 gap-10 pt-10 lg:grid-cols-[1.25fr_1fr] lg:items-start">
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

        <Scoreboard key={gender} boards={boards} />
      </section>

      {/* How each game plays: the dock at the bottom is the quick way in, this says what you'd be doing */}
      <Section n={1} title="How the games work">
        <div className="grid grid-cols-1 gap-px border bg-border lg:grid-cols-3">
          {HOW.map((g) => (
            <article key={g.title} className="flex flex-col gap-5 bg-card p-6">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <div className="label">{g.kicker}</div>
                  <h3 className="mt-1 font-display text-3xl leading-none font-black uppercase">{g.title}</h3>
                  <p className="mt-2 text-sm text-muted-foreground">{g.line}</p>
                </div>
                {/* eslint-disable-next-line @next/next/no-img-element -- small fixed-size render */}
                <img src={`/art/games/${g.art}.webp`} alt="" width={96} height={96} className="-mt-2 -mr-2 size-24 shrink-0" />
              </div>
              <ol className="flex-1 space-y-3">
                {g.steps.map((step, i) => (
                  <li key={i} className="flex gap-3 text-sm">
                    <span className="grid size-6 shrink-0 place-items-center bg-foreground font-mono text-[11px] font-bold text-background">{i + 1}</span>
                    <span className="pt-0.5">{step}</span>
                  </li>
                ))}
              </ol>
              {g.note && <p className="border-l-2 border-signal pl-3 text-xs text-muted-foreground">{g.note}</p>}
              <Button asChild size="lg" variant="outline" className="h-11 w-full font-mono uppercase sm:w-fit">
                <Link href={g.href}>{g.cta}<ArrowRightIcon /></Link>
              </Button>
            </article>
          ))}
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

      {/* The one list the scoreboard doesn't cover */}
      <Section n={3} title="Busiest grounds">
        <ol className="grid grid-cols-1 gap-px border bg-border sm:grid-cols-2 lg:grid-cols-5">
          {grounds.slice(0, 5).map((v, i) => (
            <li key={v.id} className="bg-card">
              <Link href={`/venues/${v.id}`} className="group flex h-full items-baseline gap-3 p-4 transition-colors hover:bg-accent lg:flex-col lg:gap-1">
                <span className="w-5 font-display text-xl font-bold text-muted-foreground tnum">{i + 1}</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium group-hover:text-signal">{v.name}</span>
                  <span className="label normal-case tracking-normal">{v.city}</span>
                </span>
                <span className="font-mono text-sm tnum">{fmt(v.matches)}<span className="ml-1 text-[10px] text-muted-foreground">matches</span></span>
              </Link>
            </li>
          ))}
        </ol>
        <Link href="/venues" className="mt-3 inline-flex items-center gap-1 font-mono text-xs text-muted-foreground hover:text-foreground">
          All grounds <ArrowRightIcon className="size-3" />
        </Link>
      </Section>

      <GamesDock />
    </div>
  );
}

// The records the scoreboard works through, per side, and where each one's data starts.
const BOARDS: Record<Gender, [Format, "runs" | "wickets"][]> = {
  male: [["IPL", "runs"], ["IPL", "wickets"], ["Test", "runs"], ["Test", "wickets"], ["ODI", "runs"], ["T20I", "runs"]],
  female: [["WPL", "runs"], ["WPL", "wickets"], ["W-ODI", "runs"], ["W-ODI", "wickets"], ["W-T20I", "runs"], ["W-T20I", "wickets"]],
};
const SINCE: Partial<Record<Format, number>> = {
  Test: 2001, ODI: 2002, T20I: 2005, IPL: 2008, WPL: 2023, "W-ODI": 2007, "W-T20I": 2009,
};
const LABEL: Partial<Record<Format, string>> = { Test: "Test", "W-ODI": "ODI", "W-T20I": "T20I" };

/** Top five for each record, formatted for the board. Lists the page already
    fetched are reused; a record whose call fails is left out. */
async function scoreboards(gender: Gender, have: Partial<Record<Format, [SearchResult, SearchResult]>>): Promise<Board[]> {
  const lists = await Promise.all(BOARDS[gender].map(([format, sort]) =>
    have[format]?.[sort === "runs" ? 0 : 1]
      ?? api<SearchResult>("/players", { format, sort, limit: 5 }).catch(() => null)));
  return BOARDS[gender].flatMap(([format, sort], n) => {
    const [top, ...rest] = lists[n]?.items ?? [];
    if (!top) return [];
    const runs = sort === "runs";
    const q = `?format=${encodeURIComponent(format)}`;
    return [{
      key: `${format}-${sort}`,
      title: `${LABEL[format] ?? format} · most ${sort}`,
      since: `since ${SINCE[format] ?? ""}`,
      href: `/players/${top.id}${q}`,
      more: `/players${q}&sort=${sort}`,
      value: fmt(runs ? top.runs : top.wickets),
      name: displayName(top),
      stats: runs
        ? [["Mat", fmt(top.format_matches)], ["Avg", fmt(top.bat_avg, 2)], ["SR", fmt(top.bat_sr, 1)]]
        : [["Mat", fmt(top.format_matches)], ["Per match", fmt(top.wickets && top.format_matches ? top.wickets / top.format_matches : null, 2)], ["Econ", fmt(top.bowl_econ, 2)]],
      rest: rest.slice(0, 4).map((p) => ({
        id: p.id, href: `/players/${p.id}${q}`, name: displayName(p), value: fmt(runs ? p.runs : p.wickets),
      })),
    }];
  });
}

