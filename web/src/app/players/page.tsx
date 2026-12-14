import type { Metadata } from "next";
import Link from "next/link";
import { Nothing, PageHeader } from "@/components/blocks";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Pagination, PaginationContent, PaginationItem, PaginationNext, PaginationPrevious,
} from "@/components/ui/pagination";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import {
  api, displayName, fmt, FORMAT_LABEL, FORMATS, formatsFor, ROLE_LABEL, WOMEN_FORMATS, type Format, type Role, type SearchResult,
} from "@/lib/api";
import { pageMeta } from "@/lib/site";
import { siteGender } from "@/lib/gender";


type SP = Promise<{ g?: string; q?: string; format?: string; role?: string; country?: string; sort?: string; page?: string }>;
const PAGE = 25;
const SORTS = { matches: "Matches", runs: "Runs", wickets: "Wickets" } as const;

// A ranked list (IPL by runs, women's ODI by wickets…) is its own search result; a
// name search or a role or country filter folds into the list it narrows.
export async function generateMetadata({ searchParams }: { searchParams: SP }): Promise<Metadata> {
  const sp = await searchParams;
  const f = (FORMATS as readonly string[]).includes(sp.format ?? "") ? (sp.format as Format) : undefined;
  const women = sp.g === "w" || (f ? (WOMEN_FORMATS as readonly string[]).includes(f) : false);
  const sort = f && (sp.sort === "runs" || sp.sort === "wickets") ? sp.sort : undefined;
  const page = Math.max(1, Number(sp.page) || 1);
  const who = women ? "women's " : "";
  const q = new URLSearchParams({ ...(f ? { format: f } : {}), ...(sort ? { sort } : {}), ...(women ? { g: "w" } : {}), ...(page > 1 ? { page: String(page) } : {}) });
  const path = `/players${q.size ? `?${q}` : ""}`;
  const label = f ? `${women && f !== "WPL" ? "Women's " : ""}${FORMAT_LABEL[f]}` : "";
  return pageMeta(f
    ? {
        title: sort ? `${label} most ${sort}: every player ranked` : `${label} players: matches, runs and wickets`,
        description: `Every ${f === "WPL" ? "" : who}${FORMAT_LABEL[f]} player in the records, ranked by ${sort ?? "matches"}, with batting averages, strike rates, wickets and economy.`,
        path, noindex: !!sp.q,
      }
    : {
        title: women ? "Women's cricket players: stats and records" : "Cricket players: stats for every career since 2001",
        description: women
          ? "Search every woman who has batted or bowled in ODIs, T20Is and the WPL in the records, and rank them by matches, runs or wickets."
          : "Search every player who has batted or bowled in Tests, ODIs, T20Is and the IPL since 2001, and rank them by matches, runs or wickets.",
        path, noindex: !!sp.q,
      });
}

export default async function PlayersPage({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams;
  const gender = await siteGender(sp.g);
  const formats = formatsFor(gender);
  const format = formats.includes(sp.format as Format) ? (sp.format as Format) : undefined;
  const role = ["BAT", "BOWL", "AR", "WK"].includes(sp.role ?? "") ? (sp.role as Role) : undefined;
  const sort = format && sp.sort && sp.sort in SORTS ? (sp.sort as keyof typeof SORTS) : "matches";
  const page = Math.max(1, Number(sp.page) || 1);
  const q = sp.q && sp.q.trim().length >= 2 ? sp.q.trim() : undefined;
  const res = await api<SearchResult>("/players", {
    q, format, role, country: sp.country, sort, gender, limit: PAGE, offset: (page - 1) * PAGE,
  });
  const pages = Math.ceil(res.total / PAGE);
  const link = (p: number, by: keyof typeof SORTS = sort) => {
    const u = new URLSearchParams();
    for (const [k, v] of Object.entries({ g: gender === "female" ? "w" : undefined, q, format, role, country: sp.country, sort: by === "matches" ? undefined : by })) {
      if (v) u.set(k, v);
    }
    if (p > 1) u.set("page", String(p));
    return `/players?${u}`;
  };
  // Mat, Runs and Wkts headers re-rank the whole list (the server sorts, page by page).
  const SortHead = ({ by, label }: { by: keyof typeof SORTS; label: string }) => (
    <TableHead className="label text-right" aria-sort={sort === by ? "descending" : undefined}>
      {format ? (
        <Link href={link(1, by)} scroll={false} className={sort === by ? "text-foreground" : "hover:text-foreground"}>
          {label}<span aria-hidden className={sort === by ? "ml-1 text-[9px]" : "ml-1 text-[9px] opacity-0"}>▼</span>
        </Link>
      ) : label}
    </TableHead>
  );

  return (
    <div>
      <PageHeader
        kicker={`${fmt(res.total)} ${gender === "female" ? "women's" : "men's"} players${format ? ` · ${FORMAT_LABEL[format]}` : ""}`}
        title={q ? <>“{q}”</> : "Players"}
        sub={format ? `Ranked by ${SORTS[sort].toLowerCase()} in ${FORMAT_LABEL[format]}.` : "Everyone with a ball bowled or faced in the records, most matches first."}
      />

      {/* Plain GET form: no JavaScript needed, every filter lives in the URL. */}
      <form key={gender} action="/players" className="mb-6 grid grid-cols-1 gap-3 border bg-card p-4 sm:grid-cols-2 lg:grid-cols-[1.4fr_1fr_1fr_1fr_1fr_auto] lg:items-end">
        {gender === "female" && <input type="hidden" name="g" value="w" />}
        <label className="grid gap-1.5">
          <span className="label">Name</span>
          <Input name="q" defaultValue={q} placeholder="Any" className="h-10" />
        </label>
        <label className="grid gap-1.5">
          <span className="label">Format</span>
          <Select name="format" defaultValue={format ?? "any"}>
            <SelectTrigger className="h-10 w-full"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="any">Any format</SelectItem>
              {formats.map((f) => <SelectItem key={f} value={f}>{FORMAT_LABEL[f]}</SelectItem>)}
            </SelectContent>
          </Select>
        </label>
        <label className="grid gap-1.5">
          <span className="label">Role</span>
          <Select name="role" defaultValue={role ?? "any"}>
            <SelectTrigger className="h-10 w-full"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="any">Any role</SelectItem>
              {(Object.keys(ROLE_LABEL) as Role[]).map((r) => <SelectItem key={r} value={r}>{ROLE_LABEL[r]}</SelectItem>)}
            </SelectContent>
          </Select>
        </label>
        <label className="grid gap-1.5">
          <span className="label">Country</span>
          <Input name="country" defaultValue={sp.country} placeholder="Any" className="h-10" />
        </label>
        <label className="grid gap-1.5">
          <span className="label">Rank by</span>
          <Select name="sort" defaultValue={sort}>
            <SelectTrigger className="h-10 w-full"><SelectValue /></SelectTrigger>
            <SelectContent>
              {Object.entries(SORTS).map(([k, v]) => <SelectItem key={k} value={k}>{v}</SelectItem>)}
            </SelectContent>
          </Select>
        </label>
        <Button type="submit" className="h-10 px-5">Search</Button>
      </form>

      {res.items.length === 0 ? (
        <Nothing title="No one matches">Try fewer filters, or just a surname.</Nothing>
      ) : (
        <div className="border-y">
          <Table>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead className="w-10 label">#</TableHead>
                <TableHead className="label">Player</TableHead>
                <TableHead className="label">Role</TableHead>
                <TableHead className="label">Years</TableHead>
                <SortHead by="matches" label="Mat" />
                {format && <>
                  <SortHead by="runs" label="Runs" />
                  <TableHead className="label text-right">Avg</TableHead>
                  <TableHead className="label text-right">SR</TableHead>
                  <SortHead by="wickets" label="Wkts" />
                  <TableHead className="label text-right">Econ</TableHead>
                </>}
              </TableRow>
            </TableHeader>
            <TableBody className="font-mono tnum">
              {res.items.map((p, i) => (
                <TableRow key={p.id}>
                  <TableCell className="text-muted-foreground">{(page - 1) * PAGE + i + 1}</TableCell>
                  <TableCell className="font-sans">
                    <Link href={`/players/${p.id}${format ? `?format=${format}` : ""}`} className="font-semibold hover:text-signal">
                      {displayName(p)}
                    </Link>
                    <span className="ml-2 text-xs text-muted-foreground">{p.country ?? ""}</span>
                  </TableCell>
                  <TableCell><Badge variant="outline" className="font-mono text-[10px] uppercase">{ROLE_LABEL[p.role]}</Badge></TableCell>
                  <TableCell className="text-muted-foreground">{p.era_start}–{p.era_end}</TableCell>
                  <TableCell className="text-right">{fmt(format ? p.format_matches : p.matches)}</TableCell>
                  {format && <>
                    <TableCell className={`text-right ${sort === "runs" ? "font-semibold text-signal" : ""}`}>{fmt(p.runs)}</TableCell>
                    <TableCell className="text-right">{fmt(p.bat_avg, 2)}</TableCell>
                    <TableCell className="text-right">{fmt(p.bat_sr, 1)}</TableCell>
                    <TableCell className={`text-right ${sort === "wickets" ? "font-semibold text-signal" : ""}`}>{fmt(p.wickets)}</TableCell>
                    <TableCell className="text-right">{fmt(p.bowl_econ, 2)}</TableCell>
                  </>}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}

      {pages > 1 && (
        <Pagination className="mt-6">
          <PaginationContent className="w-full justify-between">
            <PaginationItem>
              {page > 1 ? <PaginationPrevious href={link(page - 1)} /> : <span />}
            </PaginationItem>
            <PaginationItem className="label">Page {page} / {fmt(pages)}</PaginationItem>
            <PaginationItem>
              {page < pages ? <PaginationNext href={link(page + 1)} /> : <span />}
            </PaginationItem>
          </PaginationContent>
        </Pagination>
      )}
    </div>
  );
}
