import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";

import { PrivacyPolicy } from "@/features/privacy";
import { getRequestLocale } from "@/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("home");
  return { title: t("privacyPolicy") };
}

// The privacy policy (#255), for anyone, signed in or not: families read it
// before they sign up, in the interface language (#325). One column, with a
// 16px gutter on a phone.
export default async function PrivacyPage() {
  const locale = await getRequestLocale();
  return (
    <main id="main-content" className="flex-1 px-4 py-12">
      <div className="mx-auto w-full max-w-prose">
        <PrivacyPolicy locale={locale} />
      </div>
    </main>
  );
}
