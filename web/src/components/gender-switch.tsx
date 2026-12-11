"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { cookieGender } from "@/components/search-palette";
import type { Gender } from "@/lib/api";
import { cn } from "@/lib/utils";

const YEAR = 60 * 60 * 24 * 365;
const setCookie = (g: Gender) => {
  document.cookie = `gully_g=${g === "female" ? "w" : "m"}; path=/; max-age=${YEAR}; samesite=lax`;
};
// Pages whose lists follow the switch; anywhere else it goes to the players list.
const FOLLOWS = ["/players", "/venues", "/compare"];

/** Men / Women: flips the stats pages. A ?g= in a link wins and is remembered. */
export function GenderSwitch({ className, onPick }: { className?: string; onPick?: () => void }) {
  const router = useRouter();
  const path = usePathname();
  const params = useSearchParams();
  const fromLink = params.get("g") === "w" ? "female" : params.get("g") === "m" ? "male" : null;
  const [gender, setGender] = useState<Gender>("male");

  useEffect(() => {
    if (fromLink) setCookie(fromLink);
    setGender(fromLink ?? cookieGender());
  }, [fromLink]);

  function pick(g: Gender) {
    if (g === gender) return;
    setCookie(g);
    setGender(g);
    onPick?.();
    // Formats differ between the two, so the old format and players don't carry over.
    const to = FOLLOWS.includes(path) ? path : "/players";
    router.push(`${to}?g=${g === "female" ? "w" : "m"}`);
  }

  return (
    <div role="radiogroup" aria-label="Men's or women's cricket"
      className={cn("flex items-center border font-mono text-[11px] tracking-wide uppercase", className)}>
      {(["male", "female"] as const).map((g) => (
        <button key={g} type="button" role="radio" aria-checked={gender === g} onClick={() => pick(g)}
          className={cn("tap px-2 py-1 transition-colors",
            gender === g ? "bg-foreground text-background" : "text-muted-foreground hover:text-foreground")}>
          {g === "male" ? "Men" : "Women"}
        </button>
      ))}
    </div>
  );
}
