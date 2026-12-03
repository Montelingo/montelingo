import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";

import { homeNoticeKey, SignOutButton } from "@/features/auth";
import { HomeScreen } from "@/features/home";
import { loadHomeView } from "@/features/home/server";

export const metadata: Metadata = {
  title: "Montelingo",
};

// The home page (#152): the welcome for a visitor, or the family's way back
// to the map. In the (welcome) layout, so it has no site header: the screen is
// the Figma welcome, full screen. `?notice=` says what just happened, such as
// the account being deleted (#257).
type HomePageProps = {
  searchParams: Promise<{ notice?: string | string[] }>;
};

export default async function HomePage({ searchParams }: HomePageProps) {
  const { notice } = await searchParams;
  const noticeKey = homeNoticeKey(notice);
  const t = await getTranslations("auth.notices");
  return (
    <HomeScreen
      view={await loadHomeView()}
      notice={noticeKey === null ? null : t(noticeKey)}
      signOut={<SignOutButton appearance="welcome" />}
    />
  );
}
