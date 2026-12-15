import { llmsTxt } from "@/lib/agent-docs";

// llms.txt (llmstxt.org): what the site is and where its key pages are, for AI agents.
export const dynamic = "force-static";

export function GET() {
  return new Response(llmsTxt(), { headers: { "content-type": "text/plain; charset=utf-8" } });
}
