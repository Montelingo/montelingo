import { preload } from "react-dom";

import { SkeletonScreen } from "@/components/ui/SkeletonScreen";

import { MAP_BASE_IMAGE_URL } from "./MapBaseImage";

// Stands in for MapScreen while a map screen loads: the sea over the whole
// screen, with a block where the top bar will be, so nothing moves when the
// map arrives. The bottom nav (TabBar) stays on screen over it. `data-map-screen` drops LearnerShell's
// Back and Home bar here too, as on the map itself.
//
// It starts downloading the map's base art (its largest file, ~300 KB) while
// the data loads, so the art is usually cached when the map arrives instead
// of popping in after it.
export function MapScreenSkeleton() {
  preload(MAP_BASE_IMAGE_URL, { as: "image", type: "image/svg+xml" });
  return (
    <div data-map-screen>
      <SkeletonScreen>
        <div
          aria-hidden="true"
          className="fixed inset-0 animate-pulse bg-kid-sea"
        >
          <div className="flex gap-3.5 pl-safe-l pt-safe-t">
            <div className="size-touch-lg rounded-full bg-white/70" />
            <div className="h-touch-lg w-44 rounded-kid-md bg-white/70" />
          </div>
        </div>
      </SkeletonScreen>
    </div>
  );
}
