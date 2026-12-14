"use client";

import { ArrowRightIcon, CalendarDotIcon, GameControllerIcon } from "@phosphor-icons/react";
import Link from "next/link";
import { useState } from "react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { XI_COPY, XI_FORMATS } from "@/lib/xi";

// Every game, one line each. Today's XI has a challenge per format, so it opens a
// small menu of them instead of going straight to one.
const GAMES = [
  { href: "/xi", art: "xi", title: "XI Builder", line: "Draft across eras, then play the Greats" },
  { href: null, art: "daily", title: "Today's XI", line: "One draw a day per format, same for everyone" },
  { href: "/auction", art: "auction", title: "Auction", line: "Outbid friends or bots for a squad" },
  { href: "/auction?mode=squads", art: "season", title: "Season", line: "A real IPL squad, 14 matches and playoffs" },
] as const;

const ITEM = "group flex h-full w-full items-center gap-3 px-3 py-2 text-left transition-colors hover:bg-accent sm:px-4";

function Face({ art, title, line }: { art: string; title: string; line: string }) {
  return (
    <>
      {/* eslint-disable-next-line @next/next/no-img-element -- tiny fixed-size render */}
      <img src={`/art/games/${art}-160.webp`} alt="" width={44} height={44}
        className="size-11 shrink-0 transition-transform duration-300 group-hover:-translate-y-0.5 group-hover:rotate-[-4deg]" />
      <span className="min-w-0 flex-1">
        <span className="flex items-center justify-between gap-2 font-display text-lg leading-tight font-bold uppercase group-hover:text-signal">
          {title}<ArrowRightIcon className="size-3.5 shrink-0 transition-transform group-hover:translate-x-0.5" />
        </span>
        <span className="block truncate text-xs text-muted-foreground">{line}</span>
      </span>
    </>
  );
}

/** Pinned to the bottom while the home page scrolls; settles above the site footer. */
export function GamesDock() {
  const [open, setOpen] = useState(false);
  return (
    <nav aria-label="Games"
      className="sticky bottom-0 z-30 -mx-4 flex items-stretch border-t bg-background/90 pb-[env(safe-area-inset-bottom)] backdrop-blur supports-[backdrop-filter]:bg-background/75 sm:-mx-6">
      <div className="hidden items-center gap-2 border-r px-4 font-mono text-[11px] tracking-widest text-signal uppercase sm:flex sm:px-6">
        <GameControllerIcon weight="fill" className="size-4" />Play
      </div>
      <ul className="flex min-w-0 flex-1 snap-x overflow-x-auto [scrollbar-width:none]">
        {GAMES.map((g) => (
          <li key={g.title} className="min-w-52 flex-1 snap-start border-r last:border-r-0">
            {g.href ? (
              <Link href={g.href} className={ITEM}><Face {...g} /></Link>
            ) : (
              <Popover open={open} onOpenChange={setOpen}>
                <PopoverTrigger asChild>
                  <button type="button" className={ITEM} aria-label="Today's XI: pick a format"><Face {...g} /></button>
                </PopoverTrigger>
                <PopoverContent side="top" align="start" sideOffset={8} className="w-72 p-0">
                  <div className="border-b px-4 py-2.5 label">Today&apos;s challenge</div>
                  <ul className="divide-y">
                    {XI_FORMATS.map((f) => (
                      <li key={f}>
                        <Link href={`/xi/${f}/draft?daily=1`} onClick={() => setOpen(false)}
                          className="group/f flex items-center gap-3 px-4 py-3 transition-colors hover:bg-accent">
                          <CalendarDotIcon className="size-4 shrink-0 text-signal" />
                          <span className="min-w-0 flex-1">
                            <span className="block font-display text-lg leading-none font-bold uppercase group-hover/f:text-signal">{XI_COPY[f].title}</span>
                            <span className="text-xs text-muted-foreground">draws by {XI_COPY[f].unit}</span>
                          </span>
                          <ArrowRightIcon className="size-3.5 shrink-0 text-muted-foreground transition-transform group-hover/f:translate-x-0.5" />
                        </Link>
                      </li>
                    ))}
                  </ul>
                  <Link href="/xi/leaderboard" onClick={() => setOpen(false)}
                    className="block border-t px-4 py-2.5 font-mono text-[11px] text-muted-foreground uppercase hover:text-foreground">
                    Today&apos;s leaderboards →
                  </Link>
                </PopoverContent>
              </Popover>
            )}
          </li>
        ))}
      </ul>
    </nav>
  );
}
