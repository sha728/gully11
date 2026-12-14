"use client";

import { ClockCounterClockwiseIcon, MagnifyingGlassIcon, MapPinIcon, ScalesIcon, UserIcon } from "@phosphor-icons/react";
import { useRouter } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import {
  Command, CommandDialog, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList, CommandSeparator,
} from "@/components/ui/command";
import { Kbd, KbdGroup } from "@/components/ui/kbd";
import { API_URL, displayName, ROLE_LABEL, type Gender, type PlayerSummary, type VenueSummary } from "@/lib/api";
import { cn } from "@/lib/utils";

const Ctx = createContext<{ open: () => void }>({ open: () => {} });
export const useSearchPalette = () => useContext(Ctx);

/** Debounced player + venue lookup against the API; latest keystroke wins. */
/** The Men / Women switch, as the browser sees it (the cookie the header sets). */
export function cookieGender(): Gender {
  if (typeof document === "undefined") return "male";
  return /(?:^|; )gully_g=w(?:;|$)/.test(document.cookie) ? "female" : "male";
}

export function useLookup(q: string, withVenues = true, gender?: Gender) {
  const [players, setPlayers] = useState<PlayerSummary[]>([]);
  const [venues, setVenues] = useState<VenueSummary[]>([]);
  const [loading, setLoading] = useState(false);
  const seq = useRef(0);
  useEffect(() => {
    const term = q.trim();
    if (term.length < 2) {
      setPlayers([]);
      setVenues([]);
      return;
    }
    const mine = ++seq.current;
    const g = gender ?? cookieGender();
    setLoading(true);
    const t = setTimeout(async () => {
      try {
        const [p, v] = await Promise.all([
          fetch(`${API_URL}/players?q=${encodeURIComponent(term)}&limit=8&gender=${g}`).then((r) => r.json()),
          withVenues
            ? fetch(`${API_URL}/venues?q=${encodeURIComponent(term)}&limit=4&gender=${g}`).then((r) => r.json())
            : Promise.resolve([]),
        ]);
        if (mine !== seq.current) return;
        setPlayers(p.items ?? []);
        setVenues(v ?? []);
      } catch {
        if (mine === seq.current) {
          setPlayers([]);
          setVenues([]);
        }
      } finally {
        if (mine === seq.current) setLoading(false);
      }
    }, 140);
    return () => clearTimeout(t);
  }, [q, withVenues, gender]);
  return { players, venues, loading };
}

/** The part of a name that matches what was typed, marked. */
export function Mark({ text, q }: { text: string; q: string }) {
  const term = q.trim();
  const at = term.length >= 2 ? text.toLowerCase().indexOf(term.toLowerCase()) : -1;
  if (at < 0) return <>{text}</>;
  return (
    <>
      {text.slice(0, at)}
      <mark className="bg-transparent text-signal">{text.slice(at, at + term.length)}</mark>
      {text.slice(at + term.length)}
    </>
  );
}

// Recent picks from the palette, newest first; kept in this browser only.
type Recent = { href: string; label: string; meta: string; kind: "player" | "venue" };
const RECENT_KEY = "gully_recent";
function readRecent(): Recent[] {
  try {
    return JSON.parse(localStorage.getItem(RECENT_KEY) ?? "[]").slice(0, 5);
  } catch {
    return [];
  }
}
function remember(r: Recent) {
  try {
    localStorage.setItem(RECENT_KEY, JSON.stringify([r, ...readRecent().filter((x) => x.href !== r.href)].slice(0, 5)));
  } catch { /* private mode: no history */ }
}

export function playerMeta(p: PlayerSummary) {
  return [p.full_name && p.full_name !== p.name ? p.name : null, p.country, ROLE_LABEL[p.role],
    p.era_start ? `${p.era_start}–${p.era_end}` : null].filter(Boolean).join(" · ");
}

export function SearchPaletteProvider({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const { players, venues, loading } = useLookup(q);
  const [recent, setRecent] = useState<Recent[]>([]);
  useEffect(() => {
    if (open) setRecent(readRecent());
  }, [open]);

  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      const typing = (e.target as HTMLElement)?.closest("input, textarea, [contenteditable]");
      if ((e.key === "k" && (e.metaKey || e.ctrlKey)) || (e.key === "/" && !typing)) {
        e.preventDefault();
        setOpen((o) => !o);
      }
    };
    document.addEventListener("keydown", down);
    return () => document.removeEventListener("keydown", down);
  }, []);

  const go = useCallback((href: string) => {
    setOpen(false);
    setQ("");
    router.push(href);
  }, [router]);

  return (
    <Ctx.Provider value={{ open: () => setOpen(true) }}>
      {children}
      <CommandDialog open={open} onOpenChange={setOpen} title="Search Selector XI"
        description="Find a player or a ground" className="sm:max-w-xl">
        {/* Results come from the API already ranked, so cmdk's own filter stays off. */}
        <Command shouldFilter={false}>
        <CommandInput value={q} onValueChange={setQ} placeholder="Player or ground — try “Rohit”, “Lord’s”" />
        <CommandList className="max-h-[60vh]">
          {q.trim().length < 2 ? (
            <>
            {recent.length > 0 && (
              <>
                <CommandGroup heading="Recent">
                  {recent.map((r) => (
                    <CommandItem key={r.href} value={`r-${r.href}`} onSelect={() => go(r.href)}>
                      <ClockCounterClockwiseIcon />
                      <span className="font-medium">{r.label}</span>
                      <span className="flex-1 truncate text-right text-muted-foreground">{r.meta}</span>
                    </CommandItem>
                  ))}
                </CommandGroup>
                <CommandSeparator />
              </>
            )}
            <CommandGroup heading="Jump to">
              <CommandItem value="all-players" onSelect={() => go("/players")}><UserIcon />All players</CommandItem>
              <CommandItem value="compare" onSelect={() => go("/compare")}><ScalesIcon />Compare two players</CommandItem>
              <CommandItem value="venues" onSelect={() => go("/venues")}><MapPinIcon />Grounds</CommandItem>
            </CommandGroup>
            </>
          ) : (
            <>
              <CommandEmpty>{loading ? "Looking…" : "Nobody by that name. Try a surname."}</CommandEmpty>
              {players.length > 0 && (
                <CommandGroup heading="Players">
                  {players.map((p) => (
                    <CommandItem key={p.id} value={`p-${p.id}`} onSelect={() => {
                      remember({ href: `/players/${p.id}`, label: displayName(p), meta: playerMeta(p), kind: "player" });
                      go(`/players/${p.id}`);
                    }}>
                      <UserIcon />
                      <span className="font-medium"><Mark text={displayName(p)} q={q} /></span>
                      <span className="flex-1 truncate text-right text-muted-foreground">{playerMeta(p)}</span>
                    </CommandItem>
                  ))}
                </CommandGroup>
              )}
              {venues.length > 0 && (
                <>
                  <CommandSeparator />
                  <CommandGroup heading="Grounds">
                    {venues.map((v) => (
                      <CommandItem key={v.id} value={`v-${v.id}`} onSelect={() => {
                        remember({ href: `/venues/${v.id}`, label: v.name, meta: `${v.city ?? ""} · ${v.matches} matches`, kind: "venue" });
                        go(`/venues/${v.id}`);
                      }}>
                        <MapPinIcon />
                        <span className="font-medium"><Mark text={v.name} q={q} /></span>
                        <span className="flex-1 truncate text-right text-muted-foreground">{v.city} · {v.matches} matches</span>
                      </CommandItem>
                    ))}
                  </CommandGroup>
                </>
              )}
              {q.trim().length >= 2 && (
                <>
                  <CommandSeparator />
                  <CommandGroup>
                    <CommandItem value="see-all" onSelect={() => go(`/players?q=${encodeURIComponent(q.trim())}`)}>
                      <MagnifyingGlassIcon />See every player matching “{q.trim()}”
                    </CommandItem>
                  </CommandGroup>
                </>
              )}
            </>
          )}
        </CommandList>
        </Command>
      </CommandDialog>
    </Ctx.Provider>
  );
}

/** The fake input that opens the palette (header and home hero). */
/** collapse: just the magnifying glass between md and lg, where the header nav needs the room. */
export function SearchTrigger({ size = "sm", className, collapse }: { size?: "sm" | "lg"; className?: string; collapse?: boolean }) {
  const { open } = useSearchPalette();
  const lg = size === "lg";
  return (
    <button
      type="button"
      onClick={open}
      className={cn(
        "group flex w-full items-center gap-3 border border-input bg-card text-left text-muted-foreground transition-colors hover:border-foreground/40",
        lg ? "h-14 px-4 text-base" : "h-8 px-2.5 text-xs",
        collapse && "md:w-auto lg:w-full",
        className,
      )}
    >
      <MagnifyingGlassIcon className={lg ? "size-5" : "size-4"} />
      <span className={cn("flex-1 truncate", collapse && "md:hidden lg:inline")}>{lg ? "Search any player or ground since 2001" : "Search players, grounds"}</span>
      <KbdGroup className={cn("hidden sm:flex", collapse && "md:hidden lg:flex")}>
        <Kbd>Ctrl</Kbd><Kbd>K</Kbd>
      </KbdGroup>
    </button>
  );
}
