"use client";

import { useState } from "react";
import { Bar } from "@/components/blocks";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { fmt, IMPACT_KEYS, overs, type Metric, type Ranks, type SplitKind, type SplitRow, type Splits } from "@/lib/api";
import { cn } from "@/lib/utils";
import { Hint } from "@/components/hint";
import { METRIC_HELP } from "@/components/player/metrics";

export type Side = "bat" | "bowl";

const KIND_LABEL: Record<SplitKind, string> = {
  innings: "Batting first v chasing",
  position: "Batting position",
  result: "Won v lost",
  opposition: "Opposition",
};
const TEST_KIND_LABEL: Partial<Record<SplitKind, string>> = { innings: "By innings" };
// Below this many balls a row is shown faded; below MIN_SHOW it isn't shown at all.
const SMALL = 120;
const MIN_SHOW = 12;
const OPPONENTS = 10;

const th = "label h-9";

/** What a split value means, from this side's point of view. */
function labelFor(kind: SplitKind, value: string, side: Side): string {
  if (kind === "innings") {
    if (value === "set") return side === "bat" ? "Batting first" : "Defending a total";
    if (value === "chase") return side === "bat" ? "Chasing" : "Bowling first";
    return ["1st", "2nd", "3rd", "4th"][Number(value) - 1] + " innings";
  }
  if (kind === "position") return value === "1-2" ? "Opening" : value === "8-11" ? "No. 8–11" : `No. ${value}`;
  if (kind === "result") return { won: "In wins", lost: "In defeats", drawn: "In draws" }[value] ?? value;
  return `v ${value}`;
}

const balls = (r: SplitRow, side: Side) => (side === "bat" ? r.balls_faced : r.balls_bowled);

/** Several rows as one (openers together, the tail together), rates recomputed. */
function merge(rows: SplitRow[], value: string): SplitRow {
  const sum = (k: keyof SplitRow) => rows.reduce((a, r) => a + (r[k] as number), 0);
  const rate = (n: number, d: number, k = 1) => (d ? (k * n) / d : null);
  const runs = sum("runs"), bf = sum("balls_faced"), outs = sum("outs");
  const bb = sum("balls_bowled"), rc = sum("runs_conceded"), w = sum("wickets");
  const batDots = rows.reduce((a, r) => a + (r.bat_dot_pct ?? 0) * r.balls_faced / 100, 0);
  const bowlDots = rows.reduce((a, r) => a + (r.bowl_dot_pct ?? 0) * r.balls_bowled / 100, 0);
  return {
    value, runs, balls_faced: bf, outs, balls_bowled: bb, runs_conceded: rc, wickets: w,
    bat_matches: sum("bat_matches"), bat_innings: sum("bat_innings"), fours: sum("fours"), sixes: sum("sixes"),
    bowl_matches: sum("bowl_matches"), bowl_innings: sum("bowl_innings"),
    bat_avg: rate(runs, outs), bat_sr: rate(runs, bf, 100), bat_dot_pct: rate(batDots, bf, 100),
    boundary_pct: rate(sum("fours") + sum("sixes"), bf, 100),
    bowl_econ: rate(rc, bb, 6), bowl_avg: rate(rc, w), bowl_sr: rate(bb, w), bowl_dot_pct: rate(bowlDots, bb, 100),
  };
}

/** The rows to show for one kind and side: positions grouped, small samples dropped. */
export function rowsFor(s: Splits, kind: SplitKind, side: Side): SplitRow[] {
  let rows = s[kind];
  if (kind === "position") {
    const at = (vs: string[]) => rows.filter((r) => vs.includes(r.value));
    rows = [
      merge(at(["1", "2"]), "1-2"),
      ...["3", "4", "5", "6", "7"].map((v) => merge(at([v]), v)),
      merge(at(["8", "9", "10", "11"]), "8-11"),
    ];
  }
  rows = rows.filter((r) => balls(r, side) >= MIN_SHOW);
  return kind === "opposition" ? rows.slice(0, OPPONENTS) : rows;
}

/** Kinds that have anything to show for this side (bowlers have no batting position). */
export function kindsFor(s: Splits, side: Side): SplitKind[] {
  return (["innings", "position", "result", "opposition"] as const)
    .filter((k) => !(side === "bowl" && k === "position"))
    .filter((k) => rowsFor(s, k, side).length > 1);
}

/** The whole career as one row, the yardstick every split is read against. */
function careerOf(s: Splits): SplitRow {
  return merge(s.innings, "career");
}

/** How far a split's headline rate sits from the career one: a bar out from the centre
 * line, dark when it's better than usual, red when worse, capped at ±40%. */
function Versus({ value, base, higherIsBetter }: { value: number | null; base: number | null; higherIsBetter: boolean }) {
  if (value == null || base == null || !base) return <span className="text-muted-foreground">–</span>;
  const diff = (value - base) / base;
  const better = higherIsBetter ? diff > 0 : diff < 0;
  const w = Math.min(Math.abs(diff), 0.4) / 0.4 * 50;
  return (
    <div className="flex items-center justify-end gap-2">
      <span className={cn("w-11 text-right text-[11px]", Math.abs(diff) < 0.03 ? "text-muted-foreground" : better ? "text-foreground" : "text-signal")}>
        {diff > 0 ? "+" : diff < 0 ? "−" : "±"}{Math.abs(Math.round(diff * 100))}%
      </span>
      <div className="relative h-2 w-20 bg-muted" aria-hidden>
        <span className="absolute inset-y-[-2px] left-1/2 w-px bg-muted-foreground/60" />
        <span className={cn("absolute inset-y-0", better ? "bg-foreground" : "bg-signal")}
          style={diff >= 0 ? { left: "50%", width: `${w}%` } : { right: "50%", width: `${w}%` }} />
      </div>
    </div>
  );
}

function Picker<T extends string>({ value, onChange, options, label }: {
  value: T; onChange: (v: T) => void; options: { value: T; label: string }[]; label: string;
}) {
  return (
    <ToggleGroup type="single" value={value} onValueChange={(v) => v && onChange(v as T)}
      variant="outline" size="sm" aria-label={label} className="flex-wrap">
      {options.map((o) => (
        <ToggleGroupItem key={o.value} value={o.value} className="font-mono text-[11px] uppercase">{o.label}</ToggleGroupItem>
      ))}
    </ToggleGroup>
  );
}

/** A player's career cut four ways, each row read against their own career. */
export function SplitsPanel({ splits, sides, isTest }: { splits: Splits; sides: Side[]; isTest: boolean }) {
  const [side, setSide] = useState<Side>(sides[0]);
  const kinds = kindsFor(splits, side);
  const [kindPick, setKind] = useState<SplitKind>(kinds[0] ?? "innings");
  const kind = kinds.includes(kindPick) ? kindPick : kinds[0];
  if (!kind || !sides.length) return null;
  const rows = rowsFor(splits, kind, side);
  const career = careerOf(splits);
  const kindLabel = (k: SplitKind) => (isTest && TEST_KIND_LABEL[k]) || KIND_LABEL[k];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        {sides.length > 1 && (
          <Picker value={side} onChange={setSide} label="Batting or bowling"
            options={sides.map((s) => ({ value: s, label: s === "bat" ? "Batting" : "Bowling" }))} />
        )}
        <Picker value={kind} onChange={setKind} label="Split by"
          options={kinds.map((k) => ({ value: k, label: kindLabel(k) }))} />
      </div>
      <div className="border-y">
        <Table>
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              <TableHead className={th}>{kindLabel(kind)}</TableHead>
              {side === "bat" ? (
                <>
                  <TableHead className={`${th} text-right`}>Inns</TableHead>
                  <TableHead className={`${th} text-right`}>Runs</TableHead>
                  <TableHead className={`${th} text-right`}>Avg</TableHead>
                  <TableHead className={`${th} text-right`}>SR</TableHead>
                  <TableHead className={`${th} hidden text-right sm:table-cell`}>Dot %</TableHead>
                  <TableHead className={`${th} hidden text-right sm:table-cell`}>4/6 %</TableHead>
                  <TableHead className={`${th} hidden text-right md:table-cell`}>SR v career</TableHead>
                </>
              ) : (
                <>
                  <TableHead className={`${th} text-right`}>Overs</TableHead>
                  <TableHead className={`${th} text-right`}>Wkts</TableHead>
                  <TableHead className={`${th} text-right`}>Avg</TableHead>
                  <TableHead className={`${th} text-right`}>Econ</TableHead>
                  <TableHead className={`${th} hidden text-right sm:table-cell`}>Dot %</TableHead>
                  <TableHead className={`${th} hidden text-right sm:table-cell`}>Balls/wkt</TableHead>
                  <TableHead className={`${th} hidden text-right md:table-cell`}>Econ v career</TableHead>
                </>
              )}
            </TableRow>
          </TableHeader>
          <TableBody className="font-mono tnum">
            {rows.map((r) => {
              const small = balls(r, side) < SMALL;
              return (
                <TableRow key={r.value} className={cn(small && "text-muted-foreground")}>
                  <TableCell className="max-w-56 truncate font-sans font-medium">
                    {labelFor(kind, r.value, side)}{small && <span className="text-muted-foreground">*</span>}
                  </TableCell>
                  {side === "bat" ? (
                    <>
                      <TableCell className="text-right text-muted-foreground">{fmt(r.bat_innings)}</TableCell>
                      <TableCell className="text-right">{fmt(r.runs)}</TableCell>
                      <TableCell className="text-right">{r.bat_avg == null ? "–" : fmt(r.bat_avg, 1)}</TableCell>
                      <TableCell className="text-right font-semibold">{fmt(r.bat_sr, 1)}</TableCell>
                      <TableCell className="hidden text-right sm:table-cell">{fmt(r.bat_dot_pct, 1)}</TableCell>
                      <TableCell className="hidden text-right sm:table-cell">{fmt(r.boundary_pct, 1)}</TableCell>
                      <TableCell className="hidden md:table-cell"><Versus value={r.bat_sr} base={career.bat_sr} higherIsBetter /></TableCell>
                    </>
                  ) : (
                    <>
                      <TableCell className="text-right text-muted-foreground">{overs(r.balls_bowled)}</TableCell>
                      <TableCell className="text-right">{fmt(r.wickets)}</TableCell>
                      <TableCell className="text-right">{r.bowl_avg == null ? "–" : fmt(r.bowl_avg, 1)}</TableCell>
                      <TableCell className="text-right font-semibold">{fmt(r.bowl_econ, 2)}</TableCell>
                      <TableCell className="hidden text-right sm:table-cell">{fmt(r.bowl_dot_pct, 1)}</TableCell>
                      <TableCell className="hidden text-right sm:table-cell">{r.bowl_sr == null ? "–" : fmt(r.bowl_sr, 1)}</TableCell>
                      <TableCell className="hidden md:table-cell"><Versus value={r.bowl_econ} base={career.bowl_econ} higherIsBetter={false} /></TableCell>
                    </>
                  )}
                </TableRow>
              );
            })}
            <TableRow className="border-t-2 hover:bg-transparent">
              <TableCell className="label">Career</TableCell>
              {side === "bat" ? (
                <>
                  <TableCell className="text-right text-muted-foreground">{fmt(career.bat_innings)}</TableCell>
                  <TableCell className="text-right">{fmt(career.runs)}</TableCell>
                  <TableCell className="text-right">{career.bat_avg == null ? "–" : fmt(career.bat_avg, 1)}</TableCell>
                  <TableCell className="text-right font-semibold">{fmt(career.bat_sr, 1)}</TableCell>
                  <TableCell className="hidden text-right sm:table-cell">{fmt(career.bat_dot_pct, 1)}</TableCell>
                  <TableCell className="hidden text-right sm:table-cell">{fmt(career.boundary_pct, 1)}</TableCell>
                  <TableCell className="hidden md:table-cell" />
                </>
              ) : (
                <>
                  <TableCell className="text-right text-muted-foreground">{overs(career.balls_bowled)}</TableCell>
                  <TableCell className="text-right">{fmt(career.wickets)}</TableCell>
                  <TableCell className="text-right">{career.bowl_avg == null ? "–" : fmt(career.bowl_avg, 1)}</TableCell>
                  <TableCell className="text-right font-semibold">{fmt(career.bowl_econ, 2)}</TableCell>
                  <TableCell className="hidden text-right sm:table-cell">{fmt(career.bowl_dot_pct, 1)}</TableCell>
                  <TableCell className="hidden text-right sm:table-cell">{career.bowl_sr == null ? "–" : fmt(career.bowl_sr, 1)}</TableCell>
                  <TableCell className="hidden md:table-cell" />
                </>
              )}
            </TableRow>
          </TableBody>
        </Table>
      </div>
      <p className="font-mono text-[11px] text-muted-foreground">
        * fewer than {SMALL} balls.{" "}
        {kind === "opposition" && `The ${OPPONENTS} teams they've played most. `}
        {kind === "innings" && !isTest && side === "bowl" && "Defending a total: their side batted first. "}
        {kind === "result" && "Ties and no results left out. "}
        {side === "bat" ? "Outs include run outs." : "Wickets are the bowler's own."}
      </p>
    </div>
  );
}

/** Two players' splits side by side: one row per split, the better figure in bold. */
export function SplitCompare({ a, b, nameA, nameB, sides, isTest }: {
  a: Splits; b: Splits; nameA: string; nameB: string; sides: Side[]; isTest: boolean;
}) {
  const [side, setSide] = useState<Side>(sides[0]);
  const kinds = [...new Set([...kindsFor(a, side), ...kindsFor(b, side)])];
  const [kindPick, setKind] = useState<SplitKind>(kinds[0] ?? "innings");
  const kind = kinds.includes(kindPick) ? kindPick : kinds[0];
  if (!kind || !sides.length) return null;
  const ra = rowsFor(a, kind, side), rb = rowsFor(b, kind, side);
  // Every value either has; opponents in order of how much they've played them together.
  let values = [...new Set([...ra.map((r) => r.value), ...rb.map((r) => r.value)])];
  if (kind === "opposition") {
    const vol = (v: string) => [...a.opposition, ...b.opposition].filter((r) => r.value === v).reduce((s, r) => s + balls(r, side), 0);
    values = [...new Set([...a.opposition, ...b.opposition].filter((r) => balls(r, side) >= MIN_SHOW).map((r) => r.value))]
      .sort((x, y) => vol(y) - vol(x)).slice(0, OPPONENTS);
  }
  // Opposition rows are looked up in full: a team outside one player's top ten still counts.
  const pickA = (v: string) => (kind === "opposition" ? a.opposition : ra).find((r) => r.value === v);
  const pickB = (v: string) => (kind === "opposition" ? b.opposition : rb).find((r) => r.value === v);
  const cols = side === "bat"
    ? [{ k: "bat_avg", l: "Avg", d: 1, hi: true }, { k: "bat_sr", l: "SR", d: 1, hi: true }] as const
    : [{ k: "bowl_econ", l: "Econ", d: 2, hi: false }, { k: "bowl_avg", l: "Avg", d: 1, hi: false }] as const;
  const kindLabel = (k: SplitKind) => (isTest && TEST_KIND_LABEL[k]) || KIND_LABEL[k];
  const usable = (r?: SplitRow) => r && balls(r, side) >= MIN_SHOW;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        {sides.length > 1 && (
          <Picker value={side} onChange={setSide} label="Batting or bowling"
            options={sides.map((s) => ({ value: s, label: s === "bat" ? "Batting" : "Bowling" }))} />
        )}
        <Picker value={kind} onChange={setKind} label="Split by"
          options={kinds.map((k) => ({ value: k, label: kindLabel(k) }))} />
      </div>
      <div className="border-y">
        <Table>
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              <TableHead className={th}>{kindLabel(kind)}</TableHead>
              <TableHead colSpan={cols.length + 1} className={cn(th, "text-right text-chart-1")}>{nameA}</TableHead>
              <TableHead colSpan={cols.length + 1} className={cn(th, "text-right text-chart-2")}>{nameB}</TableHead>
            </TableRow>
            <TableRow className="hover:bg-transparent">
              <TableHead className={th} />
              {[0, 1].map((i) => (
                <FragmentCols key={i} first={side === "bat" ? "Inns" : "Overs"} cols={cols.map((c) => c.l)} />
              ))}
            </TableRow>
          </TableHeader>
          <TableBody className="font-mono tnum">
            {values.map((v) => {
              const x = pickA(v), y = pickB(v);
              const ux = usable(x) ? x : undefined, uy = usable(y) ? y : undefined;
              return (
                <TableRow key={v}>
                  <TableCell className="max-w-48 truncate font-sans font-medium">{labelFor(kind, v, side)}</TableCell>
                  {[ux, uy].map((r, i) => {
                    const other = i === 0 ? uy : ux;
                    return (
                      <CellGroup key={i} r={r} side={side} cols={cols}
                        win={(k, hi) => {
                          const m = r?.[k] as number | null | undefined, o = other?.[k] as number | null | undefined;
                          if (m == null || o == null || !r || !other) return false;
                          if (balls(r, side) < SMALL || balls(other, side) < SMALL) return false;
                          return hi ? m > o : m < o;
                        }} tone={i === 0 ? "a" : "b"} />
                    );
                  })}
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </div>
      <p className="font-mono text-[11px] text-muted-foreground">
        Career figures, whatever the years above. Bold: the better of the two, when both have {SMALL}+ balls.
        {kind === "opposition" && ` The ${OPPONENTS} teams they've played most between them.`}
        {kind === "result" && " Ties and no results left out."}
        {" "}{side === "bat" ? "Outs include run outs." : "Wickets are the bowler's own."}
      </p>
    </div>
  );
}

function FragmentCols({ first, cols }: { first: string; cols: string[] }) {
  return (
    <>
      <TableHead className={`${th} text-right`}>{first}</TableHead>
      {cols.map((c) => <TableHead key={c} className={`${th} text-right`}>{c}</TableHead>)}
    </>
  );
}

function CellGroup({ r, side, cols, win, tone }: {
  r?: SplitRow; side: Side; cols: readonly { k: keyof SplitRow; l: string; d: number; hi: boolean }[];
  win: (k: keyof SplitRow, hi: boolean) => boolean; tone: "a" | "b";
}) {
  if (!r) return <TableCell colSpan={cols.length + 1} className="text-right text-muted-foreground">–</TableCell>;
  return (
    <>
      <TableCell className="text-right text-muted-foreground">{side === "bat" ? fmt(r.bat_innings) : overs(r.balls_bowled)}</TableCell>
      {cols.map((c) => {
        const v = r[c.k] as number | null;
        return (
          <TableCell key={c.k} className={cn("text-right", win(c.k, c.hi) && cn("font-bold", tone === "a" ? "text-chart-1" : "text-chart-2"))}>
            {v == null ? "–" : fmt(v, c.d)}
          </TableCell>
        );
      })}
    </>
  );
}

/** What Wins added and Impact mean, in a sentence each. */
export function ImpactNote({ className }: { className?: string }) {
  return (
    <div className={cn("mt-5 max-w-3xl space-y-1.5 text-xs leading-relaxed text-muted-foreground", className)}>
      <p>
        <span className="text-foreground">Wins added</span> adds up how much every ball moved their side&apos;s
        chance of winning: a 30 that takes a chase from 40% to 70% is worth 0.3 of a win; a quick 30 when the
        game is already won is worth almost nothing. A batter&apos;s change counts against the bowler.
      </p>
      <p>
        <span className="text-foreground">Impact</span> is runs above par: what they added to the side&apos;s
        projected total, against an average player in the same spot (balls left, wickets down, that season&apos;s
        scoring). Getting out costs the runs the side would have gone on to make. For bowlers it&apos;s runs kept
        off, per full spell.
      </p>
      <p className="font-mono text-[11px]">Not in Tests; rain-shortened (DLS) games and The Hundred are left out. 0 is average.</p>
    </div>
  );
}

/** Career numbers placed among every qualified player in the format: a plain ladder
 * of "better than N%", per side. */
export function RankList({ ranks, sides, impact = false }: { ranks: Ranks; sides: Side[]; impact?: boolean }) {
  const pool = { bat: ranks.pool_batting, bowl: ranks.pool_bowling };
  // The plain stats, or the game-state ones (Wins added, Impact), each in its own section.
  const metrics = ranks.metrics.filter((m) => IMPACT_KEYS.has(m.key) === impact);
  const shown = sides.filter((s) => metrics.some((m) => m.side === s && m.qualified));
  if (!shown.length) return null;
  return (
    <div className={cn("grid grid-cols-1 gap-8", shown.length > 1 && "md:grid-cols-2")}>
      {shown.map((s) => (
        <div key={s}>
          <div className="label mb-3">
            {s === "bat" ? "Batting" : "Bowling"} · among {fmt(pool[s])} {s === "bat" ? "batters" : "bowlers"} with {ranks.min_balls_for_pool}+ balls
          </div>
          <ul className={cn("grid grid-cols-1 gap-x-12 gap-y-3", shown.length === 1 && "md:grid-cols-2")}>
            {metrics.filter((m) => m.side === s).map((m) => <RankItem key={m.key} m={m} />)}
          </ul>
        </div>
      ))}
    </div>
  );
}

function RankItem({ m }: { m: Metric }) {
  const p = m.percentile;
  const top = p == null ? null : Math.max(1, Math.round(100 - p));
  // Above the middle it's "top N%"; below, "bottom N%" reads truer than "top 70%".
  const said = top == null ? "unranked" : top <= 50 ? `top ${top}%` : `bottom ${Math.max(1, Math.round(p!))}%`;
  return (
    <li>
      <div className="mb-1.5 flex items-baseline justify-between gap-3 text-sm">
        <span>
          {METRIC_HELP[m.key] ? <Hint text={METRIC_HELP[m.key]}>{m.label}</Hint> : m.label}
          {!m.higher_is_better && <span className="text-muted-foreground"> ↓</span>}
        </span>
        <span className="font-mono text-xs tnum">
          <span className="text-muted-foreground">
            {m.value == null ? "–" : `${IMPACT_KEYS.has(m.key) && m.value > 0 ? "+" : ""}${fmt(m.value, 2)}`}
          </span>
          <span className={cn("ml-3 inline-block w-20 text-right", top != null && top <= 10 && "font-semibold text-signal")}>
            {said}
          </span>
        </span>
      </div>
      <Bar value={p ?? 0} tone={top != null && top <= 10 ? "signal" : "muted"} />
    </li>
  );
}
