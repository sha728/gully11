"use client";

import { usePathname } from "next/navigation";

/* The ground behind every page, seen from the stands: rendered in Blender
   (art/scenes.py), a day match in the light theme and a floodlit night in the dark
   one. The images and the scroll drift are set in globals.css.

   Three moods: the home page shows the ground in full; the games (XI Builder,
   auction, seasons) keep the stands and lights but calm the bright pitch where
   scorecards sit; the stats pages (players, grounds, head to head) dim it to a
   distant blur so tables and charts read as print. */
const ANALYTICS = /^\/(players|venues|compare|methodology)(\/|$)/;
const GAME = /^\/(xi|auction)(\/|$)/;

export function StadiumBackdrop() {
  const path = usePathname() ?? "/";
  const mood = ANALYTICS.test(path) ? "analytics" : GAME.test(path) ? "game" : "immersive";
  return (
    <div className="stadium" data-mood={mood} aria-hidden>
      <div className="stadium-art" />
      <div className="stadium-veil" />
    </div>
  );
}
