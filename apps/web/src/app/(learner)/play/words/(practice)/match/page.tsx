import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";

import { PracticeGame } from "@/features/games";
import { loadPractice } from "@/features/map/server";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations();
  return {
    title: t("games.practiceTitle", { game: t("activities.match") }),
  };
}

// Practice match with every learned word (#235). Recorded as a heart: see PracticeGame.
export default async function PracticeMatchPage() {
  return <PracticeGame gameId="match" {...await loadPractice("match")} />;
}
