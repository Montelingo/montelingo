import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";

import { WordsScreen } from "@/features/map";
import { loadWords } from "@/features/map/server";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("map.wordsScreen");
  return { title: t("pageTitle") };
}

// The Riječi tab: every word the child has learned, by place (#234).
export default async function WordsPage() {
  return <WordsScreen {...await loadWords()} />;
}
