import Link from "next/link";
import { useTranslations } from "next-intl";

import { CONTENT_LANG } from "../model/content";
import type { MapRegion } from "../model/map-view";
import { ChromeIcon } from "./ChromeIcon";
import { ICON_BUTTON_CLASS } from "./chrome-styles";
import { Counter } from "./Counter";
import { SoundToggle } from "./SoundToggle";

type MapTopBarProps = {
  /** Where Back goes: out of the area from the map, the map from a region. */
  backHref: string;
  /** The region the progress pill shows, if any is open. */
  region: MapRegion | null;
  /** Every place's stars, or `null` when progress failed (ADR 0009). */
  stars: number | null;
  /** The player's hearts, or `null` when progress failed (ADR 0009). */
  hearts: number | null;
};

// The map's top bar (Figma "Top bar"): Back, the region's progress, the star
// and heart counters, and the sound button on the right (#397), which turns
// the app's sound on and off.
export function MapTopBar({ backHref, region, stars, hearts }: MapTopBarProps) {
  const t = useTranslations("map");
  return (
    <div className="pointer-events-none relative z-20 col-span-full flex items-start justify-between gap-3 pl-safe-l pr-safe-r pt-safe-t">
      <div className="pointer-events-auto flex flex-wrap items-center gap-3.5">
        <Link
          href={backHref}
          aria-label={t("back")}
          className={ICON_BUTTON_CLASS}
        >
          <ChromeIcon name="back" size={28} />
        </Link>
        {region !== null ? <RegionPill region={region} /> : null}
        <Counter icon="star" label={t("stars")} value={stars} />
        <Counter icon="heart" label={t("hearts")} value={hearts} />
      </div>
      <SoundToggle label={t("sound")} className="pointer-events-auto" />
    </div>
  );
}

// The region's name, its completed/total places, and a bar of the same.
function RegionPill({ region }: { region: MapRegion }) {
  const t = useTranslations("map");
  const total = Math.max(region.placeCount, 1);
  const percent = Math.round((region.completedCount / total) * 100);
  return (
    <div
      role="group"
      aria-label={`${region.name}: ${t("placesDone", {
        completed: region.completedCount,
        total: region.placeCount,
      })}`}
      className="flex min-w-44 max-w-xs flex-col gap-1.5 rounded-kid-md border-3 border-kid-ink bg-white px-4 pb-2.5 pt-2 shadow-raised-4"
    >
      <div
        aria-hidden="true"
        className="flex items-start justify-between gap-2 font-semibold leading-tight"
      >
        <span lang={CONTENT_LANG} className="truncate text-kid-ink">
          {region.name}
        </span>
        <span className="text-kid-muted">
          {region.completedCount}/{region.placeCount}
        </span>
      </div>
      <div
        aria-hidden="true"
        className="h-2.5 overflow-hidden rounded-badge border-2 border-kid-ink bg-kid-fog"
      >
        {/* Inline style: the width is the region's progress, at run time. */}
        <div className="h-full bg-kid-green" style={{ width: `${percent}%` }} />
      </div>
    </div>
  );
}
