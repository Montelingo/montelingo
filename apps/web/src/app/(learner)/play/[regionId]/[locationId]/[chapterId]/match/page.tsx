import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";

import {
  canDealMatchGame,
  ChapterGame,
  GameUnavailable,
  gameUnavailableReason,
} from "@/features/games";
import { CONTENT_LANG } from "@/features/map/edge";
import { loadGameScreen } from "@/features/map/server";

type MatchPageProps = {
  params: Promise<{ regionId: string; locationId: string; chapterId: string }>;
};

async function loadMatch({ params }: MatchPageProps) {
  const { regionId, locationId, chapterId } = await params;
  return loadGameScreen(regionId, locationId, chapterId, "match");
}

// Through the same gate as the page, over the same cached calls.
export async function generateMetadata(
  props: MatchPageProps,
): Promise<Metadata> {
  const { chapter } = await loadMatch(props);
  const t = await getTranslations();
  return {
    title: t("games.pageTitle", {
      game: t("activities.match"),
      chapter: chapter.title,
    }),
  };
}

// A chapter's match game (ADR 0006). The gate renders the not-found page for
// an unknown place or chapter, or a game the chapter's state does not list,
// and sends a closed place back as the place's page does. Back returns to
// the chapter. Only the
// server opens a game: one it sent as `locked`, opened by URL, shows the lock
// message, and one it sent no state for says it did not load; neither shows
// the game. An open game whose chapter has too few pictures to deal says they
// are coming, rather than show an empty board. The h1 is for screen readers
// only while the game is on screen, so the game keeps the whole screen.
// Completing the game records it (#136), and when it finishes the place, its
// "Bravo!" leads on to the map (#371).
export default async function MatchPage(props: MatchPageProps) {
  const t = await getTranslations();
  const {
    chapter,
    gameState,
    learnerName,
    placeHref,
    lessonHref,
    finishesPlace,
  } = await loadMatch(props);
  const heading = (
    <>
      {t.rich("games.gameTitle", {
        game: t("activities.match"),
        chapter: chapter.title,
        word: (title) => <span lang={CONTENT_LANG}>{title}</span>,
      })}
    </>
  );

  const words = chapter.words.map(
    ({ id, text, imageUrl, imageUrl512, audioUrl }) => ({
      id,
      text,
      imageUrl,
      imageUrl512,
      audioUrl,
    }),
  );
  const unavailable = gameUnavailableReason(gameState, canDealMatchGame(words));

  if (unavailable !== null) {
    return (
      <GameUnavailable
        heading={heading}
        reason={unavailable}
        lessonHref={lessonHref}
        placeHref={placeHref}
      />
    );
  }

  return (
    <>
      <h1 className="sr-only">{heading}</h1>
      <ChapterGame
        key={chapter.id}
        gameId="match"
        chapterId={chapter.id}
        finishesPlace={finishesPlace}
        words={words}
        placeHref={placeHref}
        learnerName={learnerName ?? undefined}
      />
    </>
  );
}
