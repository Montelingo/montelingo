import { render, type RenderOptions } from "@testing-library/react";
import { createTranslator, NextIntlClientProvider } from "next-intl";
import type { ReactElement, ReactNode } from "react";

import { DEFAULT_LOCALE, type Locale, languageTag } from "@/lib/locale";

import { MESSAGES } from "./messages";

type IntlTestProviderProps = {
  locale?: Locale;
  children: ReactNode;
};

/**
 * The messages of one interface language, as the root layout provides them.
 * A `wrapper` for `renderHook()`.
 */
export function IntlTestProvider({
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

/**
 * Stands in for `next-intl/server`, which only runs in a React Server render:
 * `vi.mock("next-intl/server", () => nextIntlServerMock())`. Its
 * `getTranslations()` reads the catalog of `locale`, or of what a getter
 * returns, for a test that switches language.
 */
export function nextIntlServerMock(
  locale: Locale | (() => Locale) = DEFAULT_LOCALE,
) {
  const current = () => (typeof locale === "function" ? locale() : locale);
  return {
    getTranslations: (namespace?: string) =>
      Promise.resolve(
        createTranslator({
          locale: languageTag(current()),
          messages: MESSAGES[current()],
          // @ts-expect-error -- any namespace, as the code under test asks.
          namespace,
        }),
      ),
  };
}
