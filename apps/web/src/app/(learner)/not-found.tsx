import Link from "next/link";
import { useTranslations } from "next-intl";

import { ACTION_SIZE_STYLES, ACTION_STYLE } from "@/components/ui/action-style";
import { PLAY_PATH } from "@/features/auth";
import { cn } from "@/lib/cn";

// For notFound() inside the learner area (such as a region or place that does
// not exist): stays in the learner chrome and leads back to the map. Unknown
// URLs that match no route get the root not-found page.
export default function LearnerNotFound() {
  const t = useTranslations("notFound");
  return (
    <div className="flex flex-col items-start gap-4">
      <h1 className="text-3xl font-bold text-ink">{t("learnerTitle")}</h1>
      <p className="text-lg text-ink-muted">{t("learnerBody")}</p>
      <Link
        href={PLAY_PATH}
        className={cn(ACTION_STYLE, ACTION_SIZE_STYLES.large)}
      >
        {t("learnerAction")}
      </Link>
    </div>
  );
}
