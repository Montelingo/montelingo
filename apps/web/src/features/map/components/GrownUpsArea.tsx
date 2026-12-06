import Image from "next/image";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { type ReactNode, useId } from "react";

import { GROWN_UPS_CARD, ICON_BUTTON } from "@/components/ui/kid-styles";
import { avatarSrc } from "@/features/profile/edge";
import { cn } from "@/lib/cn";
import { fredoka } from "@/lib/fonts";

import { CONTENT_LANG } from "../model/content";
import type { GrownUpsData, RegionProgress } from "../model/grown-ups";
import { ME_PATH } from "../model/paths";
import { ChromeIcon } from "./ChromeIcon";
import { ProgressErrorNotice } from "./ProgressErrorNotice";

type GrownUpsAreaProps = Omit<GrownUpsData, "players"> & {
  /** The account's email, from `auth/me`. */
  email: string;
  /**
   * Between progress and the account: the profile feature's Players card,
   * from the page (features may not import another's components), or none.
   */
  playersCard?: ReactNode;
  /** Auth's language switch (#323), under the email, from the page. */
  languageSwitch?: ReactNode;
  /** Auth's "Preuzmi podatke" link (#258), above sign-out, from the page. */
  downloadData?: ReactNode;
  /** Auth's sign-out control, from the page: features may not import it. */
  signOut: ReactNode;
  /** Auth's "Obriši nalog" control (#257), under sign-out, from the page. */
  deleteAccount?: ReactNode;
  /** Under the cards: the link to the privacy policy. */
  children?: ReactNode;
};

// The grown-ups area, /play/me/grown-ups (Figma "Me3 · Grown-ups area",
// screen 3 of #174), behind the gate (#177): Back to Ja and the title, the
// child's progress by region, the Players card (#183), and the account with
// "Preuzmi podatke", "Odjavi se" and "Obriši nalog". There is no Settings card
// and no "This week" line yet. A centred column as wide as Figma's tablet one
// (760px), the full width less a 16px gutter on a phone, with no bottom nav. `data-map-screen` drops LearnerShell's Back and Home bar.
export function GrownUpsArea({
  explorer,
  regions,
  counts,
  needsRetry,
  email,
  playersCard,
  languageSwitch,
  downloadData,
  signOut,
  deleteAccount,
  children,
}: GrownUpsAreaProps) {
  const t = useTranslations("grownUps.area");
  const tMap = useTranslations("map");
  const tExplorer = useTranslations("profile.explorer");
  const progressId = useId();
  return (
    <div
      data-map-screen
      className={cn(
        fredoka.className,
        "fixed inset-0 overflow-y-auto bg-kid-cream",
      )}
    >
      <div className="mx-auto flex w-full max-w-3xl flex-col gap-3.5 px-4 pb-10 pt-safe-t sm:px-gutter">
        <header className="grid grid-cols-[3.5rem_1fr_3.5rem] items-center gap-2 pt-1">
          <Link
            href={ME_PATH}
            aria-label={tMap("back")}
            className={ICON_BUTTON}
          >
            <ChromeIcon name="back" size={28} />
          </Link>
          <h1 className="text-center text-2xl font-semibold leading-tight text-kid-ink">
            {t("title")}
          </h1>
        </header>
        {needsRetry ? (
          <ProgressErrorNotice message={t("progressError")} />
        ) : null}
        <section aria-labelledby={progressId} className={GROWN_UPS_CARD}>
          <div className="flex items-center gap-2.5">
            <Image
              src={avatarSrc(explorer.avatar)}
              alt=""
              aria-hidden="true"
              width={43}
              height={43}
              // Local SVGs need no resizing (see ChromeIcon).
              unoptimized
            />
            <h2
              id={progressId}
              className="min-w-0 break-words text-2xl font-semibold leading-tight text-kid-ink"
            >
              {t("progress", {
                name: explorer.name ?? tExplorer("placeholderName"),
              })}
            </h2>
          </div>
          <ul className="flex flex-col gap-2.5">
            {regions.map((region) => (
              <RegionRow key={region.id} region={region} />
            ))}
          </ul>
          {counts !== null ? (
            <p className="text-sm font-medium text-kid-muted">
              {t("counts", {
                words: counts.wordsLearned,
                stickers: counts.stickers,
              })}
            </p>
          ) : null}
        </section>
        {playersCard}
        <section aria-label={t("account")} className={GROWN_UPS_CARD}>
          <p className="flex items-center gap-2.5 text-xl font-medium text-kid-ink">
            <Image
              src="/learner/icon-mail.svg"
              alt=""
              aria-hidden="true"
              width={22}
              height={22}
              unoptimized
              className="shrink-0"
            />
            <span className="min-w-0 break-all">{email}</span>
          </p>
          {languageSwitch}
          {downloadData}
          {signOut}
          {deleteAccount}
        </section>
        {children}
      </div>
    </div>
  );
}

// A region's name, its completed places out of all of them, and a green bar
// of the same. One name for screen readers, as on the map's region pill.
function RegionRow({ region }: { region: RegionProgress }) {
  const t = useTranslations();
  const { name, completed, total } = region;
  const percent =
    completed === null || total === 0 ? 0 : (completed / total) * 100;
  return (
    <li className="flex">
      <div
        role="group"
        aria-label={t("common.count", {
          label: name,
          value:
            completed === null
              ? t("common.notLoaded")
              : t("map.placesDone", { completed, total }),
        })}
        className="flex flex-1 flex-col gap-1"
      >
        <div
          aria-hidden="true"
          className="flex items-start justify-between gap-2 font-semibold leading-tight"
        >
          <span
            lang={CONTENT_LANG}
            className="min-w-0 break-words text-kid-ink"
          >
            {name}
          </span>
          <span className="shrink-0 text-kid-muted">
            {completed ?? "–"}/{total}
          </span>
        </div>
        <div
          aria-hidden="true"
          className="h-2.5 overflow-hidden rounded-full border-[1.5px] border-kid-ink bg-kid-fog"
        >
          <div
            className="h-full rounded-full bg-kid-green"
            style={{ width: `${percent}%` }}
          />
        </div>
      </div>
    </li>
  );
}
