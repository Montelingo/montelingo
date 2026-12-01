import type { MetadataRoute } from "next";

import { KID_COLORS } from "@/lib/kid-colors";

// The web app manifest, served at /manifest.webmanifest (#186), so a family
// can add Montelingo to a tablet's home screen and open it full screen. It
// starts on the map; without a session the proxy sends it to sign-in first,
// which comes back to /play. The service worker (public/sw.js, #215) keeps
// the app shell, so it opens without a network.
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Montelingo",
    short_name: "Montelingo",
    lang: "sr-ME",
    start_url: "/play",
    scope: "/",
    display: "standalone",
    background_color: KID_COLORS.cream,
    theme_color: KID_COLORS.cream,
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
      // The eagle inside the safe zone (the middle 80%), for launchers that
      // crop the icon to their own shape.
      {
        src: "/icons/icon-maskable-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
  };
}
