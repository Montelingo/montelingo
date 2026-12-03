import { NextIntlClientProvider } from "next-intl";
import type { ReactNode } from "react";

import { MONTENEGRIN } from "@/lib/locale";

import { MESSAGES } from "./messages";

type MontenegrinOnlyProps = {
  children: ReactNode;
};

/**
 * A screen whose text is still typed in Montenegrin, waiting for its ticket
 * (#318–#322) to move it to the catalogs. It is marked `lang="sr-Latn-ME"`,
 * and the client components inside it get the Montenegrin messages, so the
 * shared ones it uses (a form's errors, a submit button's countdown) match
 * its own text in any interface language. Remove it with the screen's ticket.
 */
export function MontenegrinOnly({ children }: MontenegrinOnlyProps) {
  return (
    <NextIntlClientProvider locale={MONTENEGRIN} messages={MESSAGES.me}>
      <div lang={MONTENEGRIN} className="contents">
        {children}
      </div>
    </NextIntlClientProvider>
  );
}
