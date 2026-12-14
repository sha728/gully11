"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { API_URL } from "@/lib/api";

const KINDS = [
  ["wrong_figure", "A figure looks wrong"],
  ["missing", "Matches or seasons are missing"],
  ["name", "Name, country or role"],
  ["photo", "The photo"],
  ["other", "Something else"],
] as const;

/** "Report a data issue": a short form at the foot of player and ground pages.
 * Reports are read by hand; no names or emails are asked for. */
export function ReportIssue({ page }: { page: string }) {
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState<(typeof KINDS)[number][0]>("wrong_figure");
  const [message, setMessage] = useState("");
  const [state, setState] = useState<"idle" | "sending" | "done" | { error: string }>("idle");

  async function send(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setState("sending");
    try {
      const website = String(new FormData(e.currentTarget).get("website") ?? "");
      const r = await fetch(`${API_URL}/reports`, {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ page, kind, message, website }),
      });
      if (r.ok) return setState("done");
      const body = await r.json().catch(() => null);
      setState({ error: typeof body?.detail === "string" ? body.detail : "That didn't go through. Try again in a moment." });
    } catch {
      setState({ error: "That didn't go through. Check your connection and try again." });
    }
  }

  if (state === "done") {
    return <p role="status" className="font-mono text-xs text-muted-foreground">Thanks. Reports are read by hand; fixes land with the next data refresh.</p>;
  }
  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)}
        className="font-mono text-[11px] tracking-wider text-muted-foreground uppercase underline-offset-4 hover:text-foreground hover:underline">
        Report a data issue
      </button>
    );
  }
  return (
    <form onSubmit={send} className="surface max-w-xl space-y-4 border p-4 sm:p-5">
      <div className="label">Report a data issue</div>
      <fieldset className="space-y-2">
        <legend className="sr-only">What&apos;s wrong</legend>
        <div className="flex flex-wrap gap-2">
          {KINDS.map(([k, label]) => (
            <label key={k} className="cursor-pointer border px-2.5 py-1.5 text-xs has-checked:border-foreground has-checked:bg-foreground has-checked:text-background has-focus-visible:ring-2 has-focus-visible:ring-ring">
              <input type="radio" name="kind" value={k} checked={kind === k} onChange={() => setKind(k)} className="sr-only" />
              {label}
            </label>
          ))}
        </div>
      </fieldset>
      <div className="space-y-1.5">
        <label htmlFor="report-message" className="text-sm">What should it say, and where did you see it?</label>
        <Textarea id="report-message" required minLength={10} maxLength={1000} rows={4} value={message}
          onChange={(e) => setMessage(e.target.value)} placeholder="e.g. 2019 IPL runs show 405; the season had 464, with the match on 5 May missing." />
      </div>
      {/* For bots only: people never see or fill it. */}
      <input type="text" name="website" tabIndex={-1} autoComplete="off" aria-hidden className="hidden" />
      {typeof state === "object" && <p role="alert" className="text-sm text-signal">{state.error}</p>}
      <div className="flex items-center gap-3">
        <Button type="submit" disabled={state === "sending" || message.trim().length < 10}>{state === "sending" ? "Sending…" : "Send report"}</Button>
        <Button type="button" variant="ghost" onClick={() => setOpen(false)}>Cancel</Button>
        <span className="ml-auto font-mono text-[11px] text-muted-foreground">No names or emails.</span>
      </div>
    </form>
  );
}
