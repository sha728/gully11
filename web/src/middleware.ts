import { NextResponse, type NextRequest } from "next/server";

/** Markdown for agents: a request for "/" whose Accept header names text/markdown gets
 * the Markdown home page (app/index.md) instead of the HTML one. */
export function middleware(req: NextRequest) {
  if (/text\/markdown/i.test(req.headers.get("accept") ?? "")) {
    return NextResponse.rewrite(new URL("/index.md", req.url));
  }
}

export const config = { matcher: "/" };
