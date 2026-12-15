import type { MetadataRoute } from "next";

// Makes What If XI installable: "Install app" in Chrome and Edge, "Add to Home
// Screen" on Android and iOS. It opens full screen, without the browser's bars.
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "What If XI — cricket, ball by ball",
    short_name: "What If XI",
    description: "Player stats, head-to-heads, an all-time XI builder and IPL auction rooms with simulated seasons.",
    start_url: "/",
    scope: "/",
    display: "standalone",
    // No `orientation`: the installed app follows the phone's rotation setting. "any"
    // told Android to rotate with the sensor even with auto-rotate off.
    background_color: "#0a0d0a",
    theme_color: "#0a0d0a",
    categories: ["sports", "games"],
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    shortcuts: [
      { name: "XI Builder", url: "/xi", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
      { name: "Auction", url: "/auction", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
      { name: "Players", url: "/players", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
    ],
  };
}
