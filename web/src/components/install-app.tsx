"use client";

import { DeviceMobileIcon, ExportIcon } from "@phosphor-icons/react";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";

// Chrome, Edge and Android fire this when the site can be installed; the page can
// hold on to it and show its own button instead of waiting for the browser's.
type InstallPrompt = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };

/** "Install the app" in the footer. Chrome/Edge/Android: a button that opens the
 * browser's install dialog. iPhone/iPad Safari, which has no such dialog: how to
 * add it from the Share menu. Nothing once it's installed, or in other browsers. */
export function InstallApp() {
  const [prompt, setPrompt] = useState<InstallPrompt | null>(null);
  const [ios, setIos] = useState(false);

  useEffect(() => {
    const installed = matchMedia("(display-mode: standalone)").matches
      || (navigator as Navigator & { standalone?: boolean }).standalone === true;
    if (installed) return;
    // iPadOS reports itself as a Mac; touch points tell them apart.
    const apple = /iPhone|iPad|iPod/.test(navigator.userAgent)
      || (navigator.userAgent.includes("Macintosh") && navigator.maxTouchPoints > 1);
    setIos(apple && !/CriOS|FxiOS|EdgiOS/.test(navigator.userAgent));
    const ready = (e: Event) => {
      e.preventDefault();
      setPrompt(e as InstallPrompt);
    };
    const done = () => setPrompt(null);
    window.addEventListener("beforeinstallprompt", ready);
    window.addEventListener("appinstalled", done);
    return () => {
      window.removeEventListener("beforeinstallprompt", ready);
      window.removeEventListener("appinstalled", done);
    };
  }, []);

  if (prompt) {
    return (
      <Button variant="outline" size="sm" className="font-mono text-xs uppercase" onClick={async () => {
        await prompt.prompt();
        await prompt.userChoice;
        setPrompt(null);   // the event can only be used once
      }}>
        <DeviceMobileIcon />Install the app
      </Button>
    );
  }
  if (ios) {
    return (
      <p className="flex items-center gap-1.5 font-mono text-[11px] text-muted-foreground">
        <DeviceMobileIcon className="size-4 shrink-0" />
        Get the app: tap Share <ExportIcon className="size-3.5" aria-label="the Share button" /> then “Add to Home Screen”.
      </p>
    );
  }
  return null;
}
