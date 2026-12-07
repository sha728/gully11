"use client";

import { SpeakerHighIcon, SpeakerSlashIcon } from "@phosphor-icons/react";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { onSoundChange, play, setSoundOn, soundOn } from "@/lib/sound";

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

/** Header button: sound on or off (remembered in this browser). */
export function SoundToggle() {
  const [on, setOn] = useState<boolean | null>(null);
  useEffect(() => {
    setOn(soundOn());
    return onSoundChange(setOn);
  }, []);
  return (
    <Button variant="ghost" size="icon" data-sound="none" aria-pressed={on ?? true}
      aria-label={on === false ? "Turn sound on" : "Turn sound off"}
      onClick={() => { const next = !(on ?? true); setSoundOn(next); if (next) play("click"); }}>
      {on === false ? <SpeakerSlashIcon /> : <SpeakerHighIcon />}
    </Button>
  );
}
