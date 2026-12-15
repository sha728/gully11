"use client";

import { useEffect } from "react";
import { API_URL, type PlayerSummary, type VenueSummary } from "@/lib/api";

/** WebMCP (webmachinelearning.github.io/webmcp): offers the site's search to an AI agent
 * running in the browser, as tools it can call instead of driving the page. Does nothing
 * in browsers without navigator.modelContext, which is all of them by default today. */

type ToolResult = { content: { type: "text"; text: string }[] };
type Tool = {
  name: string;
  description: string;
  inputSchema: object;
  annotations?: { readOnlyHint?: boolean };
  execute: (input: Record<string, unknown>) => Promise<ToolResult>;
};
type ModelContext = { registerTool: (tool: Tool) => unknown; unregisterTool?: (name: string) => void };

const text = (value: unknown): ToolResult => ({ content: [{ type: "text", text: JSON.stringify(value) }] });
const gender = (g: unknown) => (g === "female" ? "female" : "male");
const term = (q: unknown) => String(q ?? "").trim().slice(0, 60);
const fail = (what: string) => text({ error: `Couldn't reach the ${what} search. Try again in a minute (the API may be waking up).` });

const TOOLS: Tool[] = [
  {
    name: "search_players",
    description:
      "Find cricket players on What If XI by name (Tests, ODIs, T20Is, IPL and women's cricket since 2001). " +
      "Returns each match's name, country, role, active years, matches played and the URL of their stats page.",
    inputSchema: {
      type: "object",
      properties: {
        query: { type: "string", minLength: 2, description: "Part of the player's name, e.g. \"Kohli\" or \"Ellyse Perry\"." },
        gender: { type: "string", enum: ["male", "female"], description: "Men's or women's cricket. Default: male." },
      },
      required: ["query"],
    },
    annotations: { readOnlyHint: true },
    async execute({ query, gender: g }) {
      const q = term(query);
      if (q.length < 2) return text({ error: "query needs at least two characters." });
      const r = await fetch(`${API_URL}/players?q=${encodeURIComponent(q)}&limit=8&gender=${gender(g)}`).catch(() => null);
      if (!r?.ok) return fail("player");
      const { items = [] }: { items?: PlayerSummary[] } = await r.json();
      return text(items.map((p) => ({
        name: p.full_name ?? p.name, country: p.country, role: p.role,
        years: p.era_start ? `${p.era_start}–${p.era_end ?? ""}` : null, matches: p.matches,
        url: `${location.origin}/players/${p.id}`,
      })));
    },
  },
  {
    name: "search_grounds",
    description: "Find cricket grounds on What If XI by name or city. Returns each ground's name, city, matches on record and the URL of its records page.",
    inputSchema: {
      type: "object",
      properties: {
        query: { type: "string", minLength: 2, description: "Part of the ground's name or its city, e.g. \"Wankhede\" or \"Melbourne\"." },
        gender: { type: "string", enum: ["male", "female"], description: "Men's or women's matches. Default: male." },
      },
      required: ["query"],
    },
    annotations: { readOnlyHint: true },
    async execute({ query, gender: g }) {
      const q = term(query);
      if (q.length < 2) return text({ error: "query needs at least two characters." });
      const r = await fetch(`${API_URL}/venues?q=${encodeURIComponent(q)}&limit=8&gender=${gender(g)}`).catch(() => null);
      if (!r?.ok) return fail("ground");
      const venues: VenueSummary[] = await r.json();
      return text(venues.map((v) => ({ name: v.name, city: v.city, matches: v.matches, url: `${location.origin}/venues/${v.id}` })));
    },
  },
];

export function WebMcpTools() {
  useEffect(() => {
    const mc = (navigator as Navigator & { modelContext?: ModelContext }).modelContext;
    if (!mc?.registerTool) return;
    for (const tool of TOOLS) {
      try { mc.registerTool(tool); } catch { /* already registered, or the API changed shape */ }
    }
    return () => { for (const tool of TOOLS) { try { mc.unregisterTool?.(tool.name); } catch { /* gone already */ } } };
  }, []);
  return null;
}
