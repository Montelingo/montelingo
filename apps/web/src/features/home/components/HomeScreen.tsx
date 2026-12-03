import Image from "next/image";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import type { ReactNode } from "react";

import { FormNotice } from "@/components/ui/FormNotice";
import { BIG_BUTTON, SMALL_LINK } from "@/components/ui/kid-styles";
import {
  ACCOUNT_PATH,
  PLAY_PATH,
  SIGN_IN_PATH,
  SIGN_UP_PATH,
} from "@/features/auth/edge";
import { PRIVACY_PATH } from "@/features/privacy/edge";
import {
  avatarSrc,
  type Explorer,
  PLACEHOLDER_EXPLORER,
} from "@/features/profile/edge";
import { cn } from "@/lib/cn";
import { MONTENEGRIN } from "@/lib/locale";

import type { HomeView } from "../model/home-view";

type HomeScreenProps = {
  view: HomeView;
  /**
   * Auth's sign-out control, from the page (`<SignOutButton
   * appearance="welcome" />`), shown where the view allows it.
   */
  signOut: ReactNode;
  /**
   * What just happened, from the page's `?notice=`, such as "Tvoj nalog je
   * obrisan.". Shown to a visitor only: a signed-in family never sees a link's
   * claim that their account is gone.
   */
  notice?: string | null;
};

// The home page's panel, / (#152, Figma "1 · Welcome & Auth"): the welcome for
// a visitor, with sign-up and sign-in, or for a signed-in family the child and
// the way back to the map, with the grown-up's account and signing out. Back
// on the map leads here, so a signed-in family is never sent on to /play. The
// welcome frame around it is the (welcome) layout's. Its footer links to the
// privacy policy (#255), for families to read before they sign up. Its text is
// in the interface language (the catalogs' `home`); the (welcome) layout around
// it is still Montenegrin, so the panel says which language it is in.
export function HomeScreen({ view, signOut, notice = null }: HomeScreenProps) {
  const t = useTranslations("home");
  return (
    // The heading sits about a quarter down, as in Figma, and the buttons at
    // the bottom of the panel.
    <div
      lang={useLocale()}
      className="flex flex-1 flex-col gap-6 pt-12 lg:pt-24"
    >
      {view.status === "visitor" ? (
        // Auth's notice and sign-out are still Montenegrin only (#318).
        <div lang={MONTENEGRIN} className="contents">
          <FormNotice
            message={notice}
            className="rounded-kid-lg border-3 border-green-700 text-lg font-semibold"
          />
        </div>
      ) : null}
      {view.status === "visitor" ? (
        <SignedOut signOut={view.canSignOut ? signOut : null} />
      ) : (
        <SignedIn explorer={view.explorer} signOut={signOut} />
      )}
      <footer className="flex justify-center">
        <Link href={PRIVACY_PATH} className={SMALL_LINK}>
          {t("privacyPolicy")}
        </Link>
      </footer>
    </div>
  );
}

type SignedOutProps = {
  /** The sign-out control, or `null` when a visitor has nothing to end. */
  signOut: ReactNode;
};

function SignedOut({ signOut }: SignedOutProps) {
  const t = useTranslations("home.signedOut");
  return (
    <>
      <div className="flex flex-col gap-3">
        <h1 className="text-4xl font-semibold text-kid-ink">{t("title")}</h1>
        <p className="text-xl font-medium text-kid-muted">{t("lead")}</p>
      </div>
      <div className="mt-auto flex flex-col gap-4">
        <Link href={SIGN_UP_PATH} className={cn(BIG_BUTTON, "bg-kid-yellow")}>
          {t("signUp")}
        </Link>
        <Link href={SIGN_IN_PATH} className={cn(BIG_BUTTON, "bg-white")}>
          {t("signIn")}
        </Link>
        {signOut !== null ? (
          <div lang={MONTENEGRIN} className="flex justify-center">
            {signOut}
          </div>
        ) : null}
      </div>
    </>
  );
}

type SignedInProps = {
  /** The child, or `null` when the profile could not be read. */
  explorer: Explorer | null;
  signOut: ReactNode;
};

function SignedIn({ explorer, signOut }: SignedInProps) {
  const t = useTranslations("home.signedIn");
  const shown = explorer ?? PLACEHOLDER_EXPLORER;
  return (
    <>
      <h1 className="text-4xl font-semibold text-kid-ink">{t("title")}</h1>
      <div className="flex items-center gap-4 rounded-kid-lg border-3 border-kid-ink bg-white p-4 shadow-raised-4">
        <Image
          src={avatarSrc(shown.avatar)}
          alt=""
          width={72}
          height={72}
          unoptimized
          className="shrink-0"
        />
        <span className="flex min-w-0 flex-col">
          <span className="break-words text-3xl font-semibold text-kid-ink">
            {shown.name}
          </span>
          {explorer !== null ? (
            <span className="text-base font-medium text-kid-muted">
              {explorer.title}
            </span>
          ) : null}
        </span>
      </div>
      <div className="mt-auto flex flex-col gap-4">
        <Link href={PLAY_PATH} className={cn(BIG_BUTTON, "bg-kid-yellow")}>
          {t("continue")}
        </Link>
        <div className="flex items-center justify-center gap-4">
          <Link href={ACCOUNT_PATH} className={SMALL_LINK}>
            {t("account")}
          </Link>
          <span lang={MONTENEGRIN} className="contents">
            {signOut}
          </span>
        </div>
      </div>
    </>
  );
}
