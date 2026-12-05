import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";

import { PracticeGame } from "@/features/games";
import { loadPractice } from "@/features/map/server";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations();
  return {
    title: t("games.practiceTitle", { game: t("activities.spell") }),
  };
}

// Sastavi riječi with every learned word (#298): practice only, no chapter
// has it (#294). Recorded as a heart: see PracticeGame.
export default async function PracticeSpellPage() {
  return <PracticeGame gameId="spell" {...await loadPractice("spell")} />;
}
