import { homeMarkdown } from "@/lib/agent-docs";

// The home page as Markdown. middleware.ts sends "/" here when a request's Accept
// header asks for text/markdown (AI agents do; browsers never do).
export const dynamic = "force-static";

export function GET() {
  return new Response(homeMarkdown(), {
    headers: { "content-type": "text/markdown; charset=utf-8", vary: "Accept" },
  });
}
