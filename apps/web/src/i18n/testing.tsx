import { render, type RenderOptions } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { ReactElement, ReactNode } from "react";

import { DEFAULT_LOCALE, type Locale, languageTag } from "@/lib/locale";

import { MESSAGES } from "./messages";

type IntlTestProviderProps = {
  locale?: Locale;
  children: ReactNode;
};

/** The messages of one interface language, as the root layout provides them. */
function IntlTestProvider({
  locale = DEFAULT_LOCALE,
  children,
}: IntlTestProviderProps) {
  return (
    <NextIntlClientProvider
      locale={languageTag(locale)}
      messages={MESSAGES[locale]}
    >
      {children}
    </NextIntlClientProvider>
  );
}

/** Testing Library's render, in one interface language (default Montenegrin). */
export function renderWithIntl(
  ui: ReactElement,
  {
    locale = DEFAULT_LOCALE,
    ...options
  }: { locale?: Locale } & RenderOptions = {},
) {
  return render(ui, {
    wrapper: ({ children }) => (
      <IntlTestProvider locale={locale}>{children}</IntlTestProvider>
    ),
    ...options,
  });
}
