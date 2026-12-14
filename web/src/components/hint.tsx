"use client";

import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

/** A label that explains itself: dotted underline, the meaning on hover or focus. */
export function Hint({ children, text, className }: { children: React.ReactNode; text: string; className?: string }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button type="button" className={cn("cursor-help text-left underline decoration-dotted decoration-from-font underline-offset-4", className)}>
          {children}
        </button>
      </TooltipTrigger>
      <TooltipContent className="max-w-72 leading-relaxed">{text}</TooltipContent>
    </Tooltip>
  );
}
