"use client";

import { useEffect, useRef } from "react";
import { cn } from "@/lib/utils";

const FRAMES = 36;
const COLS = 6;

/** The Blender-rendered ball (art/scenes.py), turning slowly on its own and faster
    as the page scrolls. Holds still for people who ask for reduced motion. */
export function SpinningBall({ className, speed = 1 }: { className?: string; speed?: number }) {
  const el = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const node = el.current;
    if (!node) return;
    const show = (f: number) => {
      const i = ((Math.round(f) % FRAMES) + FRAMES) % FRAMES;
      node.style.backgroundPosition = `${(i % COLS) * 20}% ${Math.floor(i / COLS) * 20}%`;
    };
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      show(4);
      return;
    }
    let frame = 0;
    let last = performance.now();
    let lastY = window.scrollY;
    let raf = 0;
    const tick = (now: number) => {
      const dt = Math.min(now - last, 100);
      last = now;
      const dy = window.scrollY - lastY;
      lastY = window.scrollY;
      frame += (dt / 1000) * 12 * speed + dy / 14;   // one turn in 3 s, plus scroll
      show(frame);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [speed]);

  return <div ref={el} aria-hidden className={cn("ball-sprite", className)} />;
}
