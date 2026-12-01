"use client";

import { ACTION_SIZE_STYLES, ACTION_STYLE } from "@/components/ui/action-style";
import { cn } from "@/lib/cn";
import { reloadDocument } from "@/lib/navigation";

// /play/offline: what the service worker shows for a page under /play when
// there is no network. Static, with nothing of any account. Trying again
// loads the page the child asked for, whose URL the browser kept.
export function OfflineScreen() {
  return (
    <div lang="sr-Latn-ME" className="flex flex-col items-start gap-4">
      <h1 className="text-3xl font-bold text-ink">Nema interneta</h1>
      <p className="text-lg text-ink-muted">
        Ovaj ekran treba internet. Kad se veza vrati, pokušaj ponovo.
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
