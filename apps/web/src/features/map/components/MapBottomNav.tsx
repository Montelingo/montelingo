import Link from "next/link";
import { useTranslations } from "next-intl";

import { FOCUS_RING } from "@/components/ui/kid-styles";
import { PLAY_PATH } from "@/features/auth/edge";
import { cn } from "@/lib/cn";

import { ME_PATH, PRIZES_PATH, WORDS_PATH } from "../model/paths";
import type { NavTab } from "../model/tabs";
import { ChromeIcon, type ChromeIconName } from "./ChromeIcon";

type Tab = {
  id: NavTab;
  icon: ChromeIconName;
  href: string;
};

const TABS: readonly Tab[] = [
  { id: "map", icon: "map", href: PLAY_PATH },
  { id: "words", icon: "words", href: WORDS_PATH },
  { id: "prizes", icon: "prizes", href: PRIZES_PATH },
  { id: "me", icon: "me", href: ME_PATH },
];

type MapBottomNavProps = {
  /** The tab whose page this is, drawn on the yellow chip. */
  current: NavTab;
};

// The bar's box and a tab's height (its 30px icon and one line of its name,
// in its border and padding), which BottomNavRoom shares, so the room a
// screen leaves is always the bar's height.
const BAR_BOX =
  "border-t-3 pb-[max(0.625rem,env(safe-area-inset-bottom,0px))] pt-2.5 lg:pb-2.5";
const TAB_HEIGHT = "h-[4.375rem]";

// The kid tab bar (Figma "Bottom nav"): docked to the bottom edge on phones
// and portrait tablets, floating in the bottom middle from 1024px wide. The
// current tab sits on a yellow chip. TabBar puts it on the tab screens.
export function MapBottomNav({ current }: MapBottomNavProps) {
  const t = useTranslations("map.nav");
  return (
    <nav
      aria-label={t("label")}
      className={cn(
        "pointer-events-auto flex items-center justify-between rounded-t-kid-lg border-kid-ink bg-white px-3.5 lg:w-bottom-nav lg:rounded-kid-lg",
        BAR_BOX,
      )}
    >
      {TABS.map((tab) => (
        <Link
          key={tab.id}
          href={tab.href}
          aria-current={tab.id === current ? "page" : undefined}
          className={cn(
            "flex min-w-touch-lg flex-col items-center justify-center gap-0.5 whitespace-nowrap rounded-kid-sm border-3 px-3.5 py-1.5 font-semibold leading-tight",
            TAB_HEIGHT,
            FOCUS_RING,
            tab.id === current
              ? "border-kid-ink bg-kid-yellow text-kid-ink"
              : "border-transparent text-kid-muted",
          )}
        >
          <ChromeIcon name={tab.icon} size={30} />
          {t(tab.id)}
        </Link>
      ))}
    </nav>
  );
}

/**
 * The room a tab screen leaves at its bottom for the bar, which TabBar draws
 * over it: as tall as the bar, which sits on it exactly.
 */
export function BottomNavRoom() {
  return (
    <div aria-hidden="true" className={cn(BAR_BOX, "border-transparent")}>
      <div className={TAB_HEIGHT} />
    </div>
  );
}
