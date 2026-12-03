import type { Metadata, Viewport } from "next";
import { createTranslator, NextIntlClientProvider } from "next-intl";

import { NavigationProgress } from "@/components/ui/NavigationProgress";
import { ServiceWorkerRegistration } from "@/features/offline";
import { getRequestIntl } from "@/i18n/server";
import { KID_COLORS } from "@/lib/kid-colors";

import "./globals.css";

export const metadata: Metadata = {
  title: {
    default: "Montelingo",
    template: "%s · Montelingo",
  },
  description: "Monorepo skeleton for web and api",
  // Added to an iPad's home screen, it opens full screen, without Safari's
  // bar (#186). The manifest (manifest.ts) does the same on Android.
  appleWebApp: {
    capable: true,
    title: "Montelingo",
    statusBarStyle: "default",
  },
};

// The browser's and the installed app's bar match the kid screens' cream.
export const viewport: Viewport = {
  themeColor: KID_COLORS.cream,
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  // The interface language (ADR 0011): `lang` for the whole page, and the
  // messages for client components. Montenegrin words inside an English page
  // mark themselves (<Word>).
  const { locale, messages } = await getRequestIntl();
  const t = createTranslator({ locale, messages, namespace: "layout" });
  return (
    <html lang={locale}>
      {/* A column, so each section's layout and each page's <main> can fill
          the height. The site pages add the header in (site)/layout.tsx; the
          home page, in (home), and the learner area, in (learner), are full
          screen without it. */}
      <body className="flex flex-col">
        {/* The first stop for keyboard users: past the header or the learner
            controls to the page. Every page's <main> has id="main-content". */}
        <a
          href="#main-content"
          className="sr-only rounded-lg bg-white font-semibold text-indigo-700 focus:not-sr-only focus:absolute focus:px-4 focus:py-2 focus:left-4 focus:top-4 focus:z-20 focus:outline focus:outline-2 focus:outline-offset-2 focus:outline-indigo-600"
        >
          {t("skipToContent")}
        </a>
        <NextIntlClientProvider locale={locale} messages={messages}>
          {children}
          <NavigationProgress />
          <ServiceWorkerRegistration />
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
