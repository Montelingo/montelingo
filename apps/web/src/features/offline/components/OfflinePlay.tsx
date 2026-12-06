"use client";

import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";

import {
  canDealMatchGame,
  canDealMemoryGame,
  GameUnavailable,
  gameUnavailableReason,
  MatchGame,
  MemoryGame,
} from "@/features/games";
import { LessonCards } from "@/features/lessons";
import {
  type ChapterScreenData,
  ChapterScreen,
  type GameId,
  type GameState,
  LocationScreen,
} from "@/features/map";
import { CONTENT_LANG } from "@/features/map/edge";

import {
  type OfflinePlay as DeviceOfflinePlay,
  queueResult,
  readOfflinePlay,
  requestQueueSend,
} from "../model/device-data";
import type { FinishedActivity } from "../model/offline-pack";
import {
  offlineScreenFor,
  type OfflineScreenData,
} from "../model/offline-screens";
import { OfflineMap } from "./OfflineMap";
import { OfflineScreen } from "./OfflineScreen";

type Shown = { play: DeviceOfflinePlay; screen: OfflineScreenData } | null;

// /play/offline (ADR 0010): what the service worker shows for a page under
// /play the network cannot load, at the URL the child asked for. A place
// this device kept for the active player plays from its pack: the map of
// kept places, a place, a chapter, its lesson and the games the server
// opened, with the same components as online. A link goes through the
// browser and the service worker back here, so the URL always says which
// screen it is. What finishes offline is queued, and sent once the network
// is back; Bravo names no child and claims no reward, which only the server
// knows. Anything else says it needs the internet (#218). The prerendered
// HTML shows nothing: only the device knows what to show.
export function OfflinePlay() {
  const [shown, setShown] = useState<Shown | undefined>(undefined);

  useEffect(() => {
    let isMounted = true;
    void readOfflinePlay().then((play) => {
      if (isMounted) {
        setShown(
          play === null
            ? null
            : {
                play,
                screen: offlineScreenFor(
                  window.location.pathname,
                  play.packs,
                  play.playerId,
                ),
              },
        );
      }
    });
    return () => {
      isMounted = false;
    };
  }, []);

  useSendQueueWhenOnline();

  if (shown === undefined) {
    return null;
  }
  if (shown === null || shown.screen.kind === "needs-internet") {
    return <OfflineScreen />;
  }

  const { play, screen } = shown;
  const finish = (activity: FinishedActivity) => {
    // Storage the browser refuses loses the result: there is nowhere else.
    void queueResult({
      ...activity,
      userId: play.userId,
      playerId: play.playerId,
    }).catch(() => undefined);
  };

  switch (screen.kind) {
    case "map":
      return <OfflineMap places={screen.places} />;
    case "place":
      return <LocationScreen {...screen.screen} />;
    case "chapter":
      return <ChapterScreen {...screen.screen} />;
    case "lesson":
      return (
        <>
          <h1 className="sr-only">
            <ActivityTitle activity="lesson" screen={screen.screen} />
          </h1>
          <LessonCards
            key={screen.screen.chapter.id}
            words={screen.screen.chapter.words}
            placeHref={screen.screen.placeHref}
            nextHref={screen.nextHref}
            onFinished={() =>
              finish({ kind: "lesson", chapter: screen.screen.chapter.id })
            }
          />
        </>
      );
    case "game":
      return (
        <OfflineGame
          {...screen}
          onCompleted={() =>
            finish({
              kind: "game",
              game: screen.gameId,
              chapter: screen.screen.chapter.id,
            })
          }
        />
      );
  }
}

type OfflineGameProps = {
  gameId: GameId;
  screen: ChapterScreenData;
  gameState: GameState | null;
  nextHref: string | undefined;
  onCompleted: () => void;
};

// A chapter's game, as its online page shows it (the memory and match
// pages), from the pack's state: a game the server has not opened shows why.
function OfflineGame({
  gameId,
  screen: { chapter, placeHref, lessonHref },
  gameState,
  nextHref,
  onCompleted,
}: OfflineGameProps) {
  const { words } = chapter;
  const heading = <ActivityTitle activity={gameId} screen={{ chapter }} />;
  const unavailable = gameUnavailableReason(
    gameState,
    gameId === "memory" ? canDealMemoryGame(words) : canDealMatchGame(words),
  );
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
      {gameId === "memory" ? (
        <MemoryGame
          key={chapter.id}
          words={words}
          placeHref={placeHref}
          nextHref={canDealMatchGame(words) ? nextHref : undefined}
          onCompleted={onCompleted}
        />
      ) : (
        <MatchGame
          key={chapter.id}
          words={words}
          placeHref={placeHref}
          onCompleted={onCompleted}
        />
      )}
    </>
  );
}

type ActivityTitleProps = {
  activity: "lesson" | GameId;
  screen: Pick<ChapterScreenData, "chapter">;
};

/** "Memorija: Na plaži", the chapter's title in the content's language. */
function ActivityTitle({ activity, screen }: ActivityTitleProps) {
  const t = useTranslations();
  return t.rich("games.gameTitle", {
    game: t(`activities.${activity}`),
    chapter: screen.chapter.title,
    word: (title) => <span lang={CONTENT_LANG}>{title}</span>,
  });
}

// Sends the queue once the network is back, and when the app comes back to
// the front while online (no Background Sync: Safari has none). The device's
// data is this account's already: only a load of /play online claims it.
function useSendQueueWhenOnline() {
  useEffect(() => {
    const send = () => {
      if (navigator.onLine) {
        requestQueueSend(() => undefined);
      }
    };
    const sendIfShown = () => {
      if (document.visibilityState === "visible") {
        send();
      }
    };
    send();
    window.addEventListener("online", send);
    document.addEventListener("visibilitychange", sendIfShown);
    return () => {
      window.removeEventListener("online", send);
      document.removeEventListener("visibilitychange", sendIfShown);
    };
  }, []);
}
