import Link from "next/link";
import { SortTable } from "@/components/sort-table";
import { fmt, type Format, type Meeting } from "@/lib/api";
import { cn } from "@/lib/utils";

const years = (m: Meeting) => (m.first_year === m.last_year ? `${m.first_year}` : `${m.first_year}–${m.last_year}`);

/** One batter against one bowler: the numbers that matter, scoreboard style. */
export function MeetingCard({ m, batter, bowler, tone }: {
  m: Meeting; batter: string; bowler: string; tone: "a" | "b";
}) {
  return (
    <div className="border bg-card p-4 sm:p-5">
      <div className="label">
        <span className={tone === "a" ? "text-chart-1" : "text-chart-2"}>{batter}</span> batting v {bowler}
      </div>
      <div className="mt-3 flex flex-wrap items-baseline gap-x-6 gap-y-2">
        <Stat label="Runs" value={fmt(m.runs)} big />
        <Stat label="Balls" value={fmt(m.balls)} />
        <Stat label="Outs" value={fmt(m.outs)} big />
        <Stat label="Average" value={m.average == null ? "–" : fmt(m.average, 1)} />
        <Stat label="Strike rate" value={fmt(m.strike_rate, 1)} />
      </div>
      <p className="mt-3 font-mono text-[11px] text-muted-foreground">
        {fmt(m.dot_pct, 1)}% dots · {m.fours} fours · {m.sixes} sixes · {m.matches} {m.matches === 1 ? "match" : "matches"} · {years(m)}
      </p>
    </div>
  );
}

function Stat({ label, value, big }: { label: string; value: string; big?: boolean }) {
  return (
    <div>
      <div className={cn("font-display font-black leading-none tnum", big ? "text-4xl" : "text-2xl")}>{value}</div>
      <div className="mt-1 font-mono text-[10px] tracking-wide text-muted-foreground uppercase">{label}</div>
    </div>
  );
}

/** A short list of opponents: the other player, then balls, runs, outs and strike rate. Sortable. */
export function RivalTable({ rows, side, format }: { rows: Meeting[]; side: "bat" | "bowl"; format: Format }) {
  // side = the role of the player whose page this is; the other one is listed.
  return (
    <SortTable
      cols={[
        { label: side === "bat" ? "Bowler" : "Batter", cell: "max-w-48 truncate font-sans" },
        { label: "Balls", numeric: true, cell: "text-muted-foreground" },
        { label: "Runs", numeric: true },
        { label: "Outs", numeric: true, title: "Times dismissed" },
        { label: "SR", numeric: true, title: "Runs per 100 balls" },
      ]}
      rows={rows.map((m) => {
        const id = side === "bat" ? m.bowler_id : m.batter_id;
        const name = side === "bat" ? m.bowler : m.batter;
        return {
          id,
          cells: [
            <Link key="n" href={`/players/${id}?format=${format}`} className="font-medium hover:text-signal">{name}</Link>,
            fmt(m.balls), fmt(m.runs), fmt(m.outs), fmt(m.strike_rate, 1),
          ],
          values: [name, m.balls, m.runs, m.outs, m.strike_rate],
        };
      })}
    />
  );
}
