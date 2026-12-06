import { MapPinIcon } from "@heroicons/react/24/solid";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useId } from "react";

import { FOCUS_RING } from "@/components/ui/kid-styles";
import { CONTENT_LANG, EarlPicture } from "@/features/map/edge";
import { cn } from "@/lib/cn";
import { fredoka } from "@/lib/fonts";

import type { KeptPlace } from "../model/offline-screens";

type OfflineMapProps = {
  /** The places kept on this device for the active player, by name. */
  places: readonly KeptPlace[];
};

// The map without a network (ADR 0010): the places this device kept, each a
// card that opens it, and a line saying every other place needs the
// internet. The whole map needs the server's state, so offline it is this
// list, with Earl, as on the offline screen (#218).
export function OfflineMap({ places }: OfflineMapProps) {
  const t = useTranslations("offline.map");
  const titleId = useId();
  return (
    <section
      aria-labelledby={titleId}
      className={cn(fredoka.className, "flex flex-col gap-6")}
    >
      <div className="flex items-center gap-4">
        <EarlPicture height={96} />
        <div className="flex flex-col gap-1">
          <h1 id={titleId} className="text-4xl font-semibold text-kid-ink">
            {t("title")}
          </h1>
          <p className="text-lg text-kid-muted">{t("intro")}</p>
        </div>
      </div>
      {/* eslint-disable-next-line jsx-a11y/no-redundant-roles -- Safari drops list semantics from a <ul> whose list-style is none (Tailwind's preflight), so the role is restated */}
      <ul
        role="list"
        aria-label={t("places")}
        className="grid gap-5 sm:grid-cols-2"
      >
        {places.map((place) => (
          <li key={place.id} className="flex min-w-0">
            <Link
              href={place.href}
              lang={CONTENT_LANG}
              className={cn(
                "flex min-h-touch-lg w-full items-center gap-3 rounded-kid-lg border-3 border-kid-ink bg-white px-5 py-4 text-2xl font-semibold text-kid-ink shadow-raised-4 hover:bg-kid-cream",
                FOCUS_RING,
              )}
            >
              <MapPinIcon aria-hidden="true" className="size-8 shrink-0" />
              <span className="min-w-0 break-words">{place.name}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
