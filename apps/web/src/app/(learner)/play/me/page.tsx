import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";

import { MeScreen } from "@/features/map";
import { loadMe } from "@/features/map/server";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("map.me");
  return { title: t("pageTitle") };
}

// The Ja tab: the child's buddy, name and counts.
export default async function MePage() {
  const me = await loadMe();

  return <MeScreen {...me} />;
}
