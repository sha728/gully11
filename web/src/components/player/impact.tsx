import { ImpactNote } from "@/components/splits";
import { Hint } from "@/components/hint";
import { Bar } from "@/components/blocks";
import { fmt, type Metric, type Ranks } from "@/lib/api";
import { cn } from "@/lib/utils";
import { METRIC_HELP, standing } from "./metrics";

type Side = "bat" | "bowl";

/** Wins added and Impact as headline figures, per side, with how they're worked
 * out folded away underneath. */
export function ImpactPanel({ ranks, sides }: { ranks: Ranks; sides: Side[] }) {
  const pick = (s: Side) => (["wins_added", "impact"] as const)
    .map((k) => ranks.metrics.find((m) => m.key === `${k}_${s}`))
    .filter((m): m is Metric => !!m && m.qualified);
  const shown = sides.filter((s) => pick(s).length);
  if (!shown.length) return null;
  return (
    <div className="space-y-5">
      <div className={cn("grid grid-cols-1 gap-px border-y bg-border", shown.length > 1 && "md:grid-cols-2")}>
        {shown.map((s) => (
          <div key={s} className="bg-background p-4 sm:p-5">
            <div className="label mb-4">{s === "bat" ? "With the bat" : "With the ball"}</div>
            <div className="grid grid-cols-2 gap-6">
              {pick(s).map((m) => <Figure key={m.key} m={m} />)}
            </div>
          </div>
        ))}
      </div>
      <details className="group max-w-3xl">
        <summary className="cursor-pointer font-mono text-[11px] tracking-wider text-muted-foreground uppercase marker:content-none hover:text-foreground">
          <span className="mr-1.5 inline-block transition-transform group-open:rotate-90">›</span>How these are worked out
        </summary>
        <ImpactNote />
      </details>
    </div>
  );
}

function Figure({ m }: { m: Metric }) {
  const top = m.percentile == null ? null : 100 - m.percentile;
  const elite = top != null && top <= 10;
  const v = m.value == null ? "–" : `${m.value > 0 ? "+" : ""}${fmt(m.value, m.key.startsWith("wins") ? 2 : 1)}`;
  return (
    <div className="min-w-0">
      <div className="text-sm"><Hint text={METRIC_HELP[m.key] ?? m.label}>{m.label}</Hint></div>
      <div className={cn("mt-1.5 font-display text-4xl leading-none font-bold sm:text-5xl tnum", elite && "text-signal")}>{v}</div>
      <div className={cn("mt-2 mb-1.5 font-mono text-[11px] text-muted-foreground", elite && "font-semibold text-signal")}>
        {standing(m.percentile) ?? "unranked"}
      </div>
      <Bar value={m.percentile ?? 0} tone={elite ? "signal" : "muted"} />
    </div>
  );
}
