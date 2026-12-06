"use client";

import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";

import { ACTION_SIZE_STYLES, ACTION_STYLE } from "@/components/ui/action-style";
import { cn } from "@/lib/cn";

import { ScreenNotice } from "./ScreenNotice";

// Shown when the server has not given a place its state: progress failed, or
// had no entry for it. The map still shows every place, marked "nije učitano"
// or "učitava se", and nothing can be opened until progress loads. Like
// (learner)/error.tsx, it puts the problem on our side, never on the learner
// or their device. Retrying refreshes the route, which reads progress again.
// A screen that shows something other than places says what did not load:
// `what`, a key of the catalogs' `map.progressError`, or `message` itself
// (the grown-ups area's, until #322 moves it to the catalogs).
export function ProgressErrorNotice({
  what = "places",
  message,
}: {
  what?: "places" | "page" | "words";
  message?: string;
}) {
  const t = useTranslations("map.progressError");
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [wasPending, setWasPending] = useState(false);
  const [failedRetries, setFailedRetries] = useState(0);

  // A retry has finished when isPending goes from true to false. Had it
  // worked, the screen would have dropped this notice; still here, it failed.
  // Tracked during render, not in an effect, so the line appears with the
  // refreshed screen instead of a render later.
  if (isPending !== wasPending) {
    setWasPending(isPending);
    if (!isPending) {
      setFailedRetries((count) => count + 1);
    }
  }

  function handleRetry() {
    if (isPending) {
      return;
    }
    startTransition(() => {
      router.refresh();
    });
  }

  return (
    // It stays, so the learner has time to reach the retry.
    <ScreenNotice message={message ?? t(what)} staysUntilTappedAway>
      {/* Like SubmitButton while pending: focusable, marked, and ignoring taps. */}
      <button
        type="button"
        onClick={handleRetry}
        aria-disabled={isPending ? "true" : undefined}
        className={cn(ACTION_STYLE, ACTION_SIZE_STYLES.large)}
      >
        {t("retry")}
      </button>
      {/* Seen here, heard once from the status region below. Hidden while a
          retry runs, so the answer to each one shows anew. */}
      {failedRetries > 0 && !isPending ? (
        <p aria-hidden="true" className="text-lg text-ink">
          {t("stillNotLoaded")}
        </p>
      ) : null}
      {/* Always mounted, so screen readers are already watching it. Each
          failed retry inserts a new node, which announces the same words
          again. */}
      <span role="status" className="sr-only">
        {failedRetries > 0 ? (
          <span key={failedRetries}>{t("stillNotLoaded")}</span>
        ) : null}
      </span>
    </ScreenNotice>
  );
}
