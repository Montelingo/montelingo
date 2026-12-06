import { ArrowDownTrayIcon } from "@heroicons/react/24/outline";
import { useTranslations } from "next-intl";
import { useId } from "react";

import { FOCUS_RING } from "@/components/ui/kid-styles";

import { ACCOUNT_EXPORT_PATH } from "../model/routes";

// The grown-ups area's "Preuzmi podatke" row (#258): a plain link to the
// export, through the same-origin proxy, so the session cookie goes with it
// and the browser saves the file under the API's name (ADR 0008). No fetch:
// a plain <a>, not next/link, which would try to route to it.
export function DownloadAccountData() {
  const t = useTranslations("auth.downloadData");
  const descriptionId = useId();
  return (
    <div className="flex flex-col gap-0.5">
      <a
        href={ACCOUNT_EXPORT_PATH}
        aria-describedby={descriptionId}
        className={`inline-flex min-h-touch items-center gap-2.5 self-start rounded-kid text-2xl font-semibold leading-tight text-kid-ink ${FOCUS_RING}`}
      >
        <ArrowDownTrayIcon
          aria-hidden="true"
          className="size-[22px] shrink-0"
        />
        {t("label")}
      </a>
      <p id={descriptionId} className="text-base font-medium text-kid-muted">
        {t("hint")}
      </p>
    </div>
  );
}
