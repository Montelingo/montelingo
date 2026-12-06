import { type ReactNode, useId } from "react";

import { cn } from "@/lib/cn";
import { fredoka } from "@/lib/fonts";

import { currentRegion, type MapData } from "../model/map-view";
import type { MapNotice } from "../model/notices";
import { LevelCard } from "./LevelCard";
import { BottomNavRoom } from "./MapBottomNav";
import { MapSidePanel } from "./MapSidePanel";
import { MapTopBar } from "./MapTopBar";
import { NextStopCard } from "./NextStopCard";
import { ProgressErrorNotice } from "./ProgressErrorNotice";
import { UrlNotice } from "./UrlNotice";

type MapScreenProps = MapData & {
  /** Named for screen readers; the map shows its own title. */
  title: string;
  /** The zoomed region, or `null` on the whole map. */
  focusRegionId: string | null;
  /** Where the top bar's Back goes. */
  backHref: string;
  /** Why the learner was sent here, from the page's `?notice=`. */
  notice: MapNotice | null;
  /** Whether a place has no state from the server yet, which offers a retry. */
  needsProgressRetry: boolean;
  /** The map. */
  children: ReactNode;
};

// The frame MapHome and RegionScreen share (Figma "TM1" and "M1"): the top
// bar, the side panel on the right from 1024px wide (on a window too short
// for it, scrolling on its own by wheel or touch, with no scrollbar drawn over
// the map), and the room for the bottom nav, which TabBar draws over it
// (with the next stop above it, below 1024px and on a screen tall enough),
// around the map's frame: the space
// they leave free, where the map fits the country or region whole. The rest
// of the map's art spills past the frame under them, to the screen's edges,
// and nothing scrolls. `data-map-screen` tells LearnerShell to drop its own
// Back and Home bar, which the top bar and the nav's Map tab replace here.
export function MapScreen({
  title,
  regions,
  places,
  explorer,
  stars,
  hearts,
  focusRegionId,
  backHref,
  notice,
  needsProgressRetry,
  children,
}: MapScreenProps) {
  const titleId = useId();
  const region = currentRegion(regions, places, focusRegionId);
  const nextPlace = places.find(({ isNext }) => isNext) ?? null;

  return (
    <section
      data-map-screen
      aria-labelledby={titleId}
      className={cn(
        fredoka.className,
        "fixed inset-0 grid grid-rows-map-screen overflow-hidden bg-kid-sea lg:grid-cols-map-screen",
      )}
    >
      <h1 id={titleId} className="sr-only">
        {title}
      </h1>
      <MapTopBar
        backHref={backHref}
        region={region}
        stars={stars}
        hearts={hearts}
      />
      <MapFrame>{children}</MapFrame>
      <div className="pointer-events-none relative z-20 row-start-2 hidden min-h-0 overflow-y-auto pb-3 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden pr-safe-r pt-4 lg:col-start-2 lg:block">
        <MapSidePanel
          regions={regions}
          currentRegionId={region?.id ?? null}
          nextPlace={nextPlace}
          explorer={explorer}
        />
      </div>
      {notice !== null || needsProgressRetry ? (
        <div className="fixed inset-x-0 top-24 z-20 mx-auto flex max-w-xl flex-col gap-4 px-gutter">
          {notice !== null ? <UrlNotice key={notice} notice={notice} /> : null}
          {needsProgressRetry ? <ProgressErrorNotice /> : null}
        </div>
      ) : null}
      <div className="pointer-events-none relative z-20 col-span-full flex flex-col gap-3 lg:items-center lg:pb-5">
        {nextPlace !== null ? (
          <div className="pointer-events-auto px-4 short:hidden lg:hidden">
            <NextStopCard place={nextPlace} />
          </div>
        ) : null}
        <BottomNavRoom />
      </div>
      <LevelCard regions={regions} places={places} />
    </section>
  );
}

// The space the chrome leaves free, where the map fits the country or region
// whole. It comes after the top bar in the reading order, and the map's art
// spills past it under all of the chrome to the screen's edges.
//
// From 1024px wide it spans the screen, under the side panel too, so the map
// can centre itself on the screen, in line with the bottom nav, rather than
// in the space left of the panel. `--map-panel-room` is how much of the
// frame's right side the panel's column takes, which the map keeps clear of
// (MontenegroMap); the frame is a size container, for the map's `cq` units.
function MapFrame({ children }: { children: ReactNode }) {
  return (
    <div className="relative row-start-2 m-3 lg:col-span-full lg:[--map-panel-room:calc(theme(width.side-panel)_+_theme(padding.safe-r))] lg:[container-type:size]">
      {children}
    </div>
  );
}
