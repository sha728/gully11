"use client";

import { SpeakerHighIcon, SpeakerSlashIcon } from "@phosphor-icons/react";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { channelOn, onChannelChange, play, setChannel, type Channel } from "@/lib/sound";
import { cn } from "@/lib/utils";

const SOUNDS = new Set(["click", "tick", "pick", "land"]);

/** One listener for the whole app: buttons, tabs and toggles make a soft click.
 * An element (or one of its parents) can ask for another sound with
 * ``data-sound="pick"``, or for none with ``data-sound="none"`` (it plays its own). */
export function SoundEffects() {
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      const target = e.target as Element | null;
      const el = target?.closest("button, [role='tab'], [role='switch'], a[data-slot='button'], summary, [data-sound]");
      if (!el || (el as HTMLButtonElement).disabled || el.getAttribute("aria-disabled") === "true") return;
      const name = el.closest("[data-sound]")?.getAttribute("data-sound") ?? "click";
      if (SOUNDS.has(name)) play(name as "click");
    };
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, []);
  return null;
}

const CHANNELS: { ch: Channel; label: string; note: string }[] = [
  { ch: "effects", label: "Effects", note: "Clicks, bat on ball, the gavel" },
  { ch: "music", label: "Music", note: "A dhol groove during matches and auctions" },
];

/** Header button: switch effects and music on or off
 * (each remembered in this browser). */
export function SoundToggle() {
  const [on, setOn] = useState<Record<Channel, boolean> | null>(null);
  useEffect(() => {
    const read = () => setOn({ effects: channelOn("effects"), music: channelOn("music") });
    read();
    return onChannelChange(read);
  }, []);
  const any = !on || on.effects || on.music;
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button variant="ghost" size="icon" data-sound="none" aria-label="Sound settings">
          {any ? <SpeakerHighIcon /> : <SpeakerSlashIcon />}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-64 p-2">
        <div className="px-2 pt-1 pb-2 font-mono text-[10px] tracking-widest text-muted-foreground uppercase">Sound</div>
        {CHANNELS.map(({ ch, label, note }) => {
          const value = on?.[ch] ?? true;
          return (
            <button key={ch} type="button" role="switch" aria-checked={value} data-sound="none"
              onClick={() => { setChannel(ch, !value); if (!value && ch === "effects") play("click"); }}
              className="flex w-full items-center justify-between gap-3 rounded-sm px-2 py-2 text-left hover:bg-muted">
              <span>
                <span className="block text-sm">{label}</span>
                <span className="block text-xs text-muted-foreground">{note}</span>
              </span>
              <span className={cn("relative h-5 w-9 shrink-0 rounded-full transition-colors", value ? "bg-signal" : "bg-muted-foreground/30")}>
                <span className={cn("absolute top-0.5 h-4 w-4 rounded-full bg-background transition-all", value ? "left-[18px]" : "left-0.5")} />
              </span>
            </button>
          );
        })}
      </PopoverContent>
    </Popover>
  );
}
