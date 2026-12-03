import type { ReactNode } from "react";

import { MONTENEGRIN } from "@/lib/locale";

type WordProps = {
  /** The taught word, or a location's name: Montenegrin text, never translated. */
  children: ReactNode;
  className?: string;
};

/**
 * Montenegrin text inside the interface (ADR 0011): a taught word or a place's
 * name. It is marked `lang="sr-Latn-ME"`, so a screen reader on an English
 * screen says it in Montenegrin. Words and location names are never in a
 * message catalog.
 */
export function Word({ children, className }: WordProps) {
  return (
    <span lang={MONTENEGRIN} className={className}>
      {children}
    </span>
  );
}
