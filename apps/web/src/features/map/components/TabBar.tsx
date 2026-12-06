"use client";

import { usePathname } from "next/navigation";

import { cn } from "@/lib/cn";
import { fredoka } from "@/lib/fonts";

import { tabFor } from "../model/tabs";
import { MapBottomNav } from "./MapBottomNav";

/**
 * The bottom nav on the tab screens (the map, a region's map, Riječi,
 * Nagrade and Ja), in the learner layout rather than in each screen, so it
 * stays on screen from one tab to the next, even while the next one's
 * skeleton shows. Docked to the bottom edge on phones and portrait tablets,
 * floating in the bottom middle from 1024px wide, over the screen, which
 * leaves it room (BottomNavRoom). Its tab comes from the URL (tabFor()).
 */
export function TabBar() {
  const tab = tabFor(usePathname());
  if (tab === null) {
    return null;
  }
  return (
    <div
      className={cn(
        fredoka.className,
        "pointer-events-none fixed inset-x-0 bottom-0 z-20 flex flex-col lg:items-center lg:pb-5",
      )}
    >
      <MapBottomNav current={tab} />
    </div>
  );
}
