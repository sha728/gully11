import { SpinningBall } from "@/components/spinning-ball";

// Shown while a page waits on the API, which can take up to a minute to wake on
// the free hosting plan.
export default function Loading() {
  return (
    <div className="grid min-h-[50vh] place-items-center">
      <div className="flex flex-col items-center gap-4">
        <SpinningBall className="size-20" speed={2} />
        <div className="label">Rolling the pitch…</div>
      </div>
    </div>
  );
}
