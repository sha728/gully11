import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { cn } from "@/lib/utils";
import type { SeriesStats as Stats } from "@/lib/xi";

const MINE = "Your XI";
const num = (x: number | null, dp = 1) => (x === null ? "–" : x.toFixed(dp));

/** The series' leading run-scorers and wicket-takers, from both sides. Columns
 * that matter least drop off on a phone. */
export function SeriesStats({ stats, opponent }: { stats: Stats; opponent: string }) {
  const side = (team: string) => (team === MINE ? "You" : opponent);
  return (
    <div className="grid grid-cols-1 gap-10 xl:grid-cols-2">
      <Board title="Most runs" lead={stats.batting[0] && { name: stats.batting[0].name, value: `${stats.batting[0].runs} runs` }}
        head={[["Batter"], ["M", "hidden sm:table-cell"], ["Inn", "hidden sm:table-cell"], ["Runs"], ["HS"],
               ["Avg"], ["SR"], ["100/50", "hidden sm:table-cell"], ["4s/6s", "hidden md:table-cell"]]}>
        {stats.batting.map((p, i) => (
          <TableRow key={`${p.team}:${p.id}`} className={cn(i === 0 && "bg-muted/60")}>
            <Name name={p.name} side={side(p.team)} mine={p.team === MINE} />
            <TableCell className="hidden text-right sm:table-cell">{p.matches}</TableCell>
            <TableCell className="hidden text-right sm:table-cell">{p.innings}</TableCell>
            <TableCell className={cn("text-right font-semibold", i === 0 && "text-signal")}>{p.runs}</TableCell>
            <TableCell className="text-right">{p.high}</TableCell>
            <TableCell className="text-right">{num(p.average)}</TableCell>
            <TableCell className="text-right">{num(p.strike_rate)}</TableCell>
            <TableCell className="hidden text-right sm:table-cell">{p.hundreds}/{p.fifties}</TableCell>
            <TableCell className="hidden text-right md:table-cell">{p.fours}/{p.sixes}</TableCell>
          </TableRow>
        ))}
      </Board>
      <Board title="Most wickets" lead={stats.bowling[0] && { name: stats.bowling[0].name, value: `${stats.bowling[0].wickets} wickets` }}
        head={[["Bowler"], ["M", "hidden sm:table-cell"], ["O", "hidden sm:table-cell"], ["Wkts"], ["Best"],
               ["Avg"], ["Econ"], ["SR", "hidden md:table-cell"], ["5w", "hidden sm:table-cell"]]}>
        {stats.bowling.map((p, i) => (
          <TableRow key={`${p.team}:${p.id}`} className={cn(i === 0 && "bg-muted/60")}>
            <Name name={p.name} side={side(p.team)} mine={p.team === MINE} />
            <TableCell className="hidden text-right sm:table-cell">{p.matches}</TableCell>
            <TableCell className="hidden text-right sm:table-cell">{p.overs}</TableCell>
            <TableCell className={cn("text-right font-semibold", i === 0 && "text-signal")}>{p.wickets}</TableCell>
            <TableCell className="text-right">{p.best}</TableCell>
            <TableCell className="text-right">{num(p.average)}</TableCell>
            <TableCell className="text-right">{num(p.economy, 2)}</TableCell>
            <TableCell className="hidden text-right md:table-cell">{num(p.strike_rate)}</TableCell>
            <TableCell className="hidden text-right sm:table-cell">{p.five_fors}</TableCell>
          </TableRow>
        ))}
      </Board>
    </div>
  );
}

function Board({ title, lead, head, children }: {
  title: string; lead?: { name: string; value: string }; head: [string, string?][]; children: React.ReactNode;
}) {
  return (
    <div>
      <div className="mb-2 flex flex-wrap items-baseline justify-between gap-x-3">
        <span className="label">{title}</span>
        {lead && (
          <span className="font-display text-xl font-bold uppercase">
            {lead.name} <span className="font-mono text-xs font-normal text-muted-foreground normal-case">{lead.value}</span>
          </span>
        )}
      </div>
      <div className="border-y">
        <Table>
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              {head.map(([h, cls], i) => (
                <TableHead key={h} className={cn("label h-9", i > 0 && "text-right", cls)}>{h}</TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody className="font-mono text-xs tnum">{children}</TableBody>
        </Table>
      </div>
    </div>
  );
}

function Name({ name, side, mine }: { name: string; side: string; mine: boolean }) {
  return (
    <TableCell className="max-w-40 font-sans">
      <div className="truncate font-medium">{name}</div>
      <div className={cn("truncate font-mono text-[10px]", mine ? "text-signal" : "text-muted-foreground")}>{side}</div>
    </TableCell>
  );
}
