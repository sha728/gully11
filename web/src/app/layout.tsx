import { Analytics } from "@vercel/analytics/next";
import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import { InstallApp } from "@/components/install-app";
import { SearchPaletteProvider } from "@/components/search-palette";
import { SiteHeader, Wordmark } from "@/components/site-header";
import { SoundEffects } from "@/components/sound-effects";
import { StadiumBackdrop } from "@/components/stadium";
import { themeScript } from "@/components/theme-toggle";
import { TooltipProvider } from "@/components/ui/tooltip";
import { SITE_NAME, SITE_URL } from "@/lib/site";
import { cn } from "@/lib/utils";
import "./globals.css";

// Fonts ship with the app (Fontsource packages, SIL Open Font License) instead of
// being fetched from Google Fonts at build time, which made builds fail now and then.
const display = localFont({
  src: "../../node_modules/@fontsource-variable/big-shoulders/files/big-shoulders-latin-wght-normal.woff2",
  weight: "100 900", variable: "--font-shoulders", adjustFontFallback: false,
});
const sans = localFont({
  src: "../../node_modules/@fontsource-variable/instrument-sans/files/instrument-sans-latin-wght-normal.woff2",
  weight: "400 700", variable: "--font-instrument",
});
const mono = localFont({
  src: "../../node_modules/@fontsource-variable/jetbrains-mono/files/jetbrains-mono-latin-wght-normal.woff2",
  weight: "100 800", variable: "--font-jetbrains",
});

// Hosted on free plans, the API sleeps when idle and takes about a minute to wake:
// let server-rendered pages wait for it (60 s is Vercel Hobby's ceiling).
export const maxDuration = 60;

export const metadata: Metadata = {
  // Makes link-preview pictures and canonical addresses absolute: see lib/site.ts.
  metadataBase: new URL(SITE_URL),
  title: { default: "Selector XI — cricket stats, ball by ball, and games", template: "%s — Selector XI" },
  description:
    "Ball-by-ball cricket stats since 2001 for Tests, ODIs, T20Is, the IPL and women's cricket: player pages, " +
    "head-to-heads and ground records. Then draft an XI across eras, run an IPL auction or play a season.",
  applicationName: SITE_NAME,
  keywords: ["cricket stats", "IPL stats", "player records", "head to head", "ball by ball", "IPL auction game", "cricket XI builder", "WPL stats"],
  // Added to an iPhone's home screen: open full screen under the name "Selector XI".
  appleWebApp: { capable: true, title: SITE_NAME, statusBarStyle: "black" },
  // The picture link previews show (WhatsApp, X, Slack…): rendered in Blender, art/.
  // Player and ground pages draw their own (opengraph-image.tsx beside them).
  openGraph: {
    type: "website", siteName: SITE_NAME, locale: "en_GB",
    images: [{ url: "/art/share.jpg", width: 1200, height: 630, alt: "Selector XI: stumps and a ball under floodlights" }],
  },
  twitter: { card: "summary_large_image" },
};

// The phone's status bar and the installed app's title bar follow the theme.
export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f7f3eb" },
    { media: "(prefers-color-scheme: dark)", color: "#0a0d0a" },
  ],
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" suppressHydrationWarning className={cn(display.variable, sans.variable, mono.variable)}>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body className="min-h-dvh">
        <StadiumBackdrop />
        <SoundEffects />
        <TooltipProvider delayDuration={150}>
          <SearchPaletteProvider>
            <SiteHeader />
            <main className="mx-auto max-w-7xl px-4 pt-8 pb-16 sm:px-6">{children}</main>
            <footer className="border-t">
              <div className="mx-auto grid grid-cols-1 max-w-7xl gap-6 px-4 py-10 sm:px-6 md:grid-cols-[auto_1fr]">
                <div className="space-y-3">
                  <Wordmark />
                  <InstallApp />
                </div>
                <p className="max-w-3xl text-xs leading-relaxed text-muted-foreground md:justify-self-end md:text-right">
                  Ball-by-ball data from <a className="underline underline-offset-2 hover:text-foreground" href="https://cricsheet.org/">Cricsheet</a>{" "}
                  (<a className="underline underline-offset-2 hover:text-foreground" href="https://cricsheet.org/licensing/">ODC-BY</a>):
                  men&apos;s Tests from Dec 2001, ODIs from 2002, T20Is from 2005 and every IPL match; women&apos;s ODIs from 2007, T20Is from 2009 and every WPL match. A few older
                  internationals are missing, so some career totals sit below the official ones. Names from
                  Wikidata (CC0); player details from Wikipedia (CC BY-SA 4.0).
                </p>
              </div>
            </footer>
          </SearchPaletteProvider>
        </TooltipProvider>
        {/* Vercel Web Analytics: page views only, no cookies; does nothing in development. */}
        <Analytics />
      </body>
    </html>
  );
}
