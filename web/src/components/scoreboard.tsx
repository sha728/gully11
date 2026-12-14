"use client";

import { ArrowUpRightIcon } from "@phosphor-icons/react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";

/** One record on the board, already formatted on the server. */
export interface Board {
  key: string;
  title: string;          // "IPL · most runs"
  since: string;          // "since 2008"
  href: string;           // the leader's page
  more: string;           // everyone, ranked the same way
  value: string;          // "9,336"
  name: string;
  stats: [string, string][];
  rest: { id: string; href: string; name: string; value: string }[];
}

const EVERY = 6000;

/** The home page's scoreboard, working through a handful of records. Pauses while you point at it or tab into it. */
export function Scoreboard({ boards }: { boards: Board[] }) {
  const [i, setI] = useState(0);
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    if (paused || boards.length < 2) return;
    const t = setTimeout(() => setI((n) => (n + 1) % boards.length), EVERY);
    return () => clearTimeout(t);
  }, [i, paused, boards.length]);

  const b = boards[i];
  if (!b) return null;
  return (
    // Frosted glass over the stadium rather than a slab on top of it, in the page's
    // own colours, so it reads as part of the ground in either theme.
    <div className="group/card relative overflow-hidden border border-foreground/10 bg-background/45 shadow-[0_40px_80px_-50px_rgb(0_0_0/0.7)] backdrop-blur-md backdrop-saturate-150"
      onMouseEnter={() => setPaused(true)} onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)} onBlur={() => setPaused(false)}>
      {/* which record, and a way to pick one; the lit segment fills while it waits */}
      <div className="flex gap-1 px-5 pt-3" role="tablist" aria-label="Records">
        {boards.map((x, n) => (
          <button key={x.key} type="button" role="tab" aria-selected={n === i} aria-label={x.title}
            onClick={() => setI(n)} className="group/seg h-4 flex-1 cursor-pointer">
            <span className="block h-0.5 overflow-hidden bg-foreground/15 transition-colors group-hover/seg:bg-foreground/35">
              <span key={n === i ? `${i}-${paused}` : undefined}
                className={cn("block h-full bg-signal",
                  n < i ? "w-full" : n > i ? "w-0" : paused ? "w-full" : "scoreboard-fill w-full")} />
            </span>
          </button>
        ))}
      </div>
      {/* the leader opens their page; each of the next four opens theirs */}
      <div key={b.key} className="px-5 pt-3 pb-5 sm:px-6">
        <div className="flex items-center justify-between font-mono text-[11px] tracking-widest text-muted-foreground uppercase">
          <span>{b.title}</span>
          <span className="flex items-center gap-1.5">
            <span className="size-1.5 animate-pulse rounded-full bg-signal" />{b.since}
            {/* the full list behind this record: shows when you point at the card */}
            <Link href={b.more} aria-label={`Everyone: ${b.title}`}
              className="-my-1 ml-1 flex items-center gap-1 px-1 py-1 text-foreground opacity-0 transition-opacity group-hover/card:opacity-100 hover:text-signal focus-visible:opacity-100">
              All<ArrowUpRightIcon className="size-3.5" />
            </Link>
          </span>
        </div>
        <Link href={b.href} className="group block">
          <div className="animate-in fade-in slide-in-from-bottom-3 duration-500 motion-reduce:animate-none">
            <div className="mt-4 font-display text-[clamp(4rem,9vw,6.5rem)] leading-none font-black text-signal tnum">
              {b.value}
            </div>
            <div className="mt-1 truncate font-display text-3xl font-bold uppercase group-hover:underline group-hover:decoration-signal group-hover:underline-offset-4">{b.name}</div>
          </div>
          <div className="mt-5 grid grid-cols-3 divide-x divide-foreground/10 border-y border-foreground/10 font-mono text-xs">
            {b.stats.map(([k, v]) => (
              <div key={k} className="py-2 pl-3 first:pl-0">
                <div className="text-muted-foreground">{k}</div>
                <div className="mt-0.5 text-lg tnum">{v}</div>
              </div>
            ))}
          </div>
        </Link>
        <ol className="mt-3 font-mono text-xs">
          {b.rest.map((p, n) => (
            <li key={p.id}>
              <Link href={p.href} className="group/row -mx-2 flex items-baseline gap-3 px-2 py-1 transition-colors hover:bg-foreground/5">
                <span className="w-4 text-muted-foreground tnum">{n + 2}</span>
                <span className="flex-1 truncate group-hover/row:text-signal">{p.name}</span>
                <span className="tnum">{p.value}</span>
              </Link>
            </li>
          ))}
        </ol>
      </div>
    </div>
  );
}
