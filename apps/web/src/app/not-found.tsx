import Link from "next/link";
import { useTranslations } from "next-intl";

import { SiteHeader } from "@/features/auth/server";

// Replaces Next.js's default 404 page, which has no <main> for the root
// layout's "Skip to content" link to land on. It renders inside the root
// layout only, outside (site)/layout.tsx, so it adds the site header itself.
export default function NotFound() {
  const t = useTranslations("notFound");
  return (
    <>
      <SiteHeader />
      <main
        id="main-content"
        className="grid flex-1 place-items-center px-4 py-12 sm:px-8"
      >
        <div className="flex max-w-md flex-col items-start gap-4">
          <h1 className="text-2xl font-bold text-slate-900">{t("title")}</h1>
          <p className="text-slate-700">{t("body")}</p>
          <Link
            href="/"
            className="font-medium text-indigo-700 underline underline-offset-2 hover:text-indigo-900 focus-visible:rounded-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600"
          >
            {t("home")}
          </Link>
        </div>
      </main>
    </>
  );
}
