import type { Metadata } from "next";

import { OfflinePlay } from "@/features/offline";

export const metadata: Metadata = {
  title: "Nema interneta",
};

// Built once, at build time, for everyone: the service worker caches it and
// serves it for any page under /play without a network (ADR 0010). It plays
// the places this device kept, from the device's storage, and says any
// other screen needs the internet. It sits in
// its own route group, outside play/layout.tsx and its session check. Static
// rendering has no request, so even the root not-found's site header, which
// Next.js renders into every page's tree, reads no cookies here.
export const dynamic = "force-static";

export default function OfflinePage() {
  return <OfflinePlay />;
}
