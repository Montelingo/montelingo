import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";

import { PrizesScreen } from "@/features/map";
import { loadPrizes } from "@/features/map/server";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("map.prizes");
  return { title: t("pageTitle") };
}

// The Prizes tab: a sticker per place, by region, and the stars.
export default async function PrizesPage() {
  const prizes = await loadPrizes();

  return <PrizesScreen {...prizes} />;
}
