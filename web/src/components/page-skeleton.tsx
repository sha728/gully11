import { Skeleton } from "@/components/ui/skeleton";

/** The shape of a player or ground page while it loads: title, tabs, scoreboard, two
 * panels, so the page doesn't jump when the numbers arrive. */
export function StatsPageSkeleton({ portrait = false }: { portrait?: boolean }) {
  return (
    <div className="space-y-12" aria-busy="true" aria-label="Loading">
      <div>
        <div className="flex items-center justify-between gap-6">
          <div className="space-y-3">
            <Skeleton className="h-14 w-72 sm:h-20 sm:w-[28rem]" />
            <Skeleton className="h-4 w-64" />
            <div className="flex gap-2"><Skeleton className="h-6 w-24" /><Skeleton className="h-6 w-28" /></div>
          </div>
          {portrait && <Skeleton className="aspect-[4/5] w-24 sm:w-32" />}
        </div>
        <div className="seam mt-5 opacity-40" aria-hidden />
        <div className="mt-6 flex gap-4">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-5 w-14" />)}</div>
      </div>
      <div className="grid grid-cols-2 gap-px border-y bg-border sm:grid-cols-3 lg:grid-cols-5">
        {[0, 1, 2, 3, 4].map((i) => (
          <div key={i} className="space-y-2 bg-background px-4 py-5">
            <Skeleton className="h-3 w-16" /><Skeleton className="h-10 w-24" /><Skeleton className="h-3 w-20" />
          </div>
        ))}
      </div>
      <div className="grid grid-cols-1 gap-12 lg:grid-cols-[1.7fr_1fr]">
        <Skeleton className="h-80" />
        <div className="space-y-4">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-8" />)}</div>
      </div>
    </div>
  );
}
