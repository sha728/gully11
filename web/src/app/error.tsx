"use client";

import Link from "next/link";
import { useEffect } from "react";
import { Button } from "@/components/ui/button";

// A page that couldn't load: most often the API still waking on the free plan, so
// trying again is the first thing offered.
export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);
  return (
    <div className="grid place-items-center py-24 text-center">
      <div className="label">Rain stopped play</div>
      <h1 className="mt-4 font-display text-4xl font-extrabold uppercase sm:text-5xl">This page didn&apos;t load</h1>
      <p className="mt-3 max-w-md text-sm text-muted-foreground">
        The stats server may still be waking up, which can take up to a minute. Try again; if it keeps happening, come back shortly.
      </p>
      <div className="mt-6 flex gap-3">
        <Button onClick={reset}>Try again</Button>
        <Button asChild variant="outline"><Link href="/">Back to the middle</Link></Button>
      </div>
      {error.digest && <p className="mt-6 font-mono text-[11px] text-muted-foreground">Ref {error.digest}</p>}
    </div>
  );
}
