"use client";

import { TrophyIcon } from "@phosphor-icons/react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { auctionApi, saveSeat } from "@/lib/auction";
import { cn } from "@/lib/utils";

/** One click into a season: a room with the real IPL 2026 squads, no auction. You
 * land in its lobby to look through the squads and take a team. */
export function QuickPlay({ label = "Play a season", variant = "default", className }: {
  label?: string; variant?: "default" | "outline"; className?: string;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function go() {
    setBusy(true);
    setError(null);
    try {
      const seat = await auctionApi.create({ nickname: "You", teams: 10, humans: 1, speed: "normal", mode: "squads" });
      saveSeat(seat);
      router.push(`/auction/${seat.code}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't set up the season.");
      setBusy(false);
    }
  }

  return (
    <span className="inline-flex flex-col gap-1">
      <Button size="lg" variant={variant} onClick={go} disabled={busy} className={cn("h-11 font-mono uppercase", className)}>
        <TrophyIcon weight="fill" />{busy ? "Setting up…" : label}
      </Button>
      {error && <span className="text-xs text-destructive">{error}</span>}
    </span>
  );
}
