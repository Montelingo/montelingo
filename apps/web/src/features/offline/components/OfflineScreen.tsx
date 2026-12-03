"use client";

import { useEffect } from "react";

import { ACTION_SIZE_STYLES, ACTION_STYLE } from "@/components/ui/action-style";
import { EarlPicture } from "@/features/map/edge";
import { cn } from "@/lib/cn";
import { reloadDocument } from "@/lib/navigation";

// /play/offline: what the service worker shows for a page under /play when
// there is no network (#218). Static, with nothing of any account. A child
// sees Earl waiting, not an error; a grown-up reads why and what to do. Calm,
// as the map's error state: no red, no warning sign. The browser kept the URL
// the child asked for, so loading it again opens that page: by itself as soon
// as the network is back, or with the button.
export function OfflineScreen() {
  useEffect(() => {
    window.addEventListener("online", reloadDocument);
    return () => window.removeEventListener("online", reloadDocument);
  }, []);

  return (
    <div
      lang="sr-Latn-ME"
      className="mx-auto flex max-w-xl flex-col items-center gap-5 py-8 text-center"
    >
      <EarlPicture height={140} />
      <h1 className="text-3xl font-bold text-ink">Nema interneta</h1>
      <p className="text-lg text-ink-muted">
        Ovaj ekran treba internet. Čim se veza vrati, otvoriće se sam.
      </p>
      <button
        type="button"
        onClick={reloadDocument}
        className={cn(ACTION_STYLE, ACTION_SIZE_STYLES.large)}
      >
        Pokušaj ponovo
      </button>
    </div>
  );
}
