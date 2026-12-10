import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { fmt, type Matchup } from "@/lib/api";
import { cn } from "@/lib/utils";

export const SPLIT_LABEL: Record<Matchup["split"], string> = {
  pace: "v pace", spin: "v spin", L: "v left-handers", R: "v right-handers",
};

const SHORT: Record<Matchup["split"], string> = {
  pace: "Pace", spin: "Spin", L: "Left-hand", R: "Right-hand",
};

/** "+12%" / "−8%" against par (1 = what an average player got in the same matches). */
export function parText(x: number | null): string {
  if (x == null) return "–";
  const pct = Math.round((x - 1) * 100);
  return pct === 0 ? "par" : `${pct > 0 ? "+" : "−"}${Math.abs(pct)}%`;
}

/** Whether a vs-par figure is better than par for the player. */
function good(m: Matchup, which: "runs" | "wickets"): boolean | null {
  const x = which === "runs" ? m.runs_vs_par : m.wickets_vs_par;
  if (x == null || Math.abs(x - 1) < 0.03) return null;
  const up = x > 1;
  return m.role === "bat" ? (which === "runs" ? up : !up) : which === "runs" ? !up : up;
}

function Par({ m, which }: { m: Matchup; which: "runs" | "wickets" }) {
  const g = good(m, which);
  return (
    <span className={cn(g === true && "font-semibold text-foreground", g === false && "text-muted-foreground")}>
      {parText(which === "runs" ? m.runs_vs_par : m.wickets_vs_par)}
    </span>
  );
}

const th = "label h-9";

/** One player's splits for one role: pace/spin for batting, left/right-handers for bowling. */
export function MatchupTable({ rows }: { rows: Matchup[] }) {
  const bat = rows[0]?.role === "bat";
  return (
    <div className="border-y">
      <Table>
        <TableHeader>
          <TableRow className="hover:bg-transparent">
            <TableHead className={th}>{bat ? "Bowling" : "Batting"}</TableHead>
            <TableHead className={`${th} text-right`}>Balls</TableHead>
            <TableHead className={`${th} text-right`}>{bat ? "Runs" : "Wkts"}</TableHead>
            <TableHead className={`${th} text-right`}>{bat ? "Avg" : "Econ"}</TableHead>
            <TableHead className={`${th} text-right`}>{bat ? "SR" : "Balls/wkt"}</TableHead>
            <TableHead className={`${th} text-right`} title="Runs against par">± Runs</TableHead>
            <TableHead className={`${th} text-right`} title={bat ? "How often out, against par" : "Wickets against par"}>
              {bat ? "± Outs" : "± Wkts"}
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody className="font-mono tnum">
          {rows.map((m) => (
            <TableRow key={m.split} className={cn(m.small_sample && "text-muted-foreground")}>
              <TableCell className="font-sans font-medium">
                {SHORT[m.split]}{m.small_sample && <span title="Fewer than 120 balls"> *</span>}
              </TableCell>
              <TableCell className="text-right text-muted-foreground">{fmt(m.balls)}</TableCell>
              <TableCell className="text-right">{bat ? fmt(m.runs) : fmt(m.wickets)}</TableCell>
              <TableCell className="text-right font-semibold">{bat ? fmt(m.average, 1) : fmt(m.economy, 2)}</TableCell>
              <TableCell className="text-right">{fmt(m.strike_rate, 1)}</TableCell>
              <TableCell className="text-right"><Par m={m} which="runs" /></TableCell>
              <TableCell className="text-right"><Par m={m} which="wickets" /></TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

export const PAR_NOTE =
  "± against par: what an average player got against the same kind of opponent in the same matches (competition, year " +
  "and phase). +7% runs = 7% more runs than par. Bold: better than par. * fewer than 120 balls.";
