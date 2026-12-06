"use client";

import { useTranslations } from "next-intl";
import {
  type ReactNode,
  useCallback,
  useEffect,
  useReducer,
  useRef,
  useState,
} from "react";

import { FOCUS_RING } from "@/components/ui/kid-styles";
import { useWordPicturesReady } from "@/components/ui/use-word-pictures-ready";
import { Word } from "@/components/ui/Word";
import { WordImage } from "@/components/ui/WordImage";
import { CONTENT_LANG, wordNumeral } from "@/features/map/edge";
import { cn } from "@/lib/cn";
import { fredoka } from "@/lib/fonts";
import type { Random } from "@/lib/random";
import { useIsHydrated } from "@/lib/use-is-hydrated";
import { SETTLE_DELAY_MS } from "@/lib/use-settled";

import {
  type CardFace,
  cardFace,
  createMemoryGame,
  isComplete,
  isMissShowing,
  type MemoryCard,
  memoryReducer,
  type MemoryState,
  type MemoryWord,
} from "../model/memory";
import { useGameVisit } from "../hooks/use-game-visit";
import { useRightWordSound } from "../hooks/use-right-word-sound";
import { bravoNext, BravoScreen, type GameReward } from "./BravoScreen";

export type MemoryGameProps = {
  /**
   * The chapter's words. The game is dealt when it mounts and again on "Igraj
   * ponovo", so a new chapter needs a new `key`.
   */
  words: readonly MemoryWord[];
  /**
   * Where the way back leads from "Bravo!": the place's screen, or for
   * practice, Riječi.
   */
  placeHref: string;
  /** The way back's label: "Nazad na mjesto" unless given. */
  backLabel?: string;
  /**
   * The chapter's Match, where the "Bravo!" screen's yellow "Spoji riječi"
   * leads (#372). Without it, the way back takes the yellow.
   */
  nextHref?: string;
  /**
   * The map, where the first "Bravo!" leads with a yellow "Otvorio se put!"
   * when this game finished its place (#371), in place of any other step
   * forward. A replay's "Bravo!" leaves it out, as it does the sticker.
   */
  roadOpenHref?: string;
  /**
   * Whether finishing teaches new words, as a chapter's game does. Practice
   * plays words the child already knows, so its "Bravo!" only praises.
   */
  teachesWords?: boolean;
  /**
   * Called once, when every pair is found: the game then counts as played
   * (ADR 0006). Playing again does not call it a second time.
   */
  onCompleted?: () => void;
  /**
   * Calls `onCompleted` for every game played to the end, not only the
   * first: practice records each one (ADR 0009).
   */
  reportsEveryGame?: boolean;
  /** The learner's name, for "Bravo, Mia!". Without it, "Bravo!". */
  learnerName?: string;
  /**
   * The place's sticker, when this game completes the place. The first
   * "Bravo!" screen shows it; a second game gives nothing new, so its "Bravo!"
   * leaves the card and the new words out.
   */
  reward?: GameReward | null;
  /**
   * Shown on every "Bravo!" screen when the result did not save, with its
   * retry: the route's, since the game does no fetching.
   */
  saveNotice?: ReactNode;
  /** Shuffles the deal. Tests pass their own, so a deal repeats. */
  random?: Random;
};

const NO_GAME: MemoryState = { cards: [], faceUp: [], matched: [] };

/** How long a miss stays turned over, so the child sees both pictures. */
export const MISS_DELAY_MS = 1000;

/**
 * How long the last pair shows before "Bravo!", so the child sees it; longer
 * while its word is said.
 */
export const BRAVO_DELAY_MS = 800;

/** How long the "Bravo!" buttons ignore presses after the screen appears. */
export { SETTLE_DELAY_MS };

type Phase = "playing" | "complete" | "bravo";

/**
 * How wide a card's picture shows: a third of the screen in portrait, a
 * quarter of the learner column (72rem at most) in landscape. On a tablet at
 * 2× that is the 512 px file.
 */
const CARD_SIZES = "(orientation: landscape) min(25vw, 18rem), 33vw";

/** A pair marker's size, and the space the loading board keeps for the row. */
const PAIR_MARKER = "size-8";

/** The pairs row above the board, and the board below it. */
const BOARD_FRAME = "flex min-h-0 flex-1 flex-col gap-3";

/**
 * The board's grid: 3 × 4 in portrait, 4 × 3 in landscape. It takes the
 * height the row of found pairs leaves it.
 */
const BOARD_GRID = cn(
  "grid min-h-0 flex-1 grid-cols-3 grid-rows-4 gap-3",
  "landscape:grid-cols-4 landscape:grid-rows-3",
);

// A chapter's memory game (#132, #133, ADR 0006): #131's model on a board of
// up to 12 cards, then a "Bravo!" screen once every pair is found. It takes
// the chapter's words and does no fetching; the route (#135) loads them. The
// copy is Montenegrin, so the game carries the content's language.
//
// "Igraj ponovo" deals a new game: the board mounts again under a new key, so
// it shuffles again and keeps no state from the last round.
//
// The deal is random, so it is made in the browser only: the server's HTML
// and the hydrating render would deal differently, and React keeps the
// server's pictures where they differ. Until the page hydrates there is no
// board; after a client-side navigation it is there at once.
export function MemoryGame({
  words,
  placeHref,
  backLabel,
  nextHref,
  roadOpenHref,
  teachesWords = true,
  onCompleted,
  reportsEveryGame = false,
  learnerName,
  reward,
  saveNotice,
  random = Math.random,
}: MemoryGameProps) {
  const t = useTranslations("games");
  const tActivities = useTranslations("activities");
  const isHydrated = useIsHydrated();
  const [phase, setPhase] = useState<Phase>("playing");
  const [pairs, setPairs] = useState(0);

  const handleComplete = useCallback((found: number) => {
    setPairs(found);
    setPhase((current) => (current === "playing" ? "complete" : current));
  }, []);

  // The board shows the last pair a moment, then "Bravo!".
  const handleBravo = useCallback(() => {
    setPhase((current) => (current === "complete" ? "bravo" : current));
  }, []);

  const { game, isReplay, playAgain } = useGameVisit(
    phase !== "playing",
    onCompleted,
    reportsEveryGame,
  );

  if (phase === "bravo") {
    return (
      <BravoScreen
        message={
          isReplay || !teachesWords
            ? t("allPairs")
            : t("wordsLearned", { count: pairs })
        }
        placeHref={placeHref}
        backLabel={backLabel}
        learnerName={learnerName}
        reward={isReplay ? null : (reward ?? null)}
        saveNotice={saveNotice}
        next={bravoNext({
          roadOpenHref,
          roadOpenLabel: t("roadOpen"),
          isReplay,
          next:
            nextHref === undefined
              ? undefined
              : { label: tActivities("match"), href: nextHref },
        })}
        onPlayAgain={() => {
          playAgain();
          setPhase("playing");
        }}
      />
    );
  }

  if (!isHydrated) {
    return null;
  }

  return (
    <Board
      key={game}
      words={words}
      random={random}
      shouldFocusFirstOnMount={isReplay}
      onComplete={handleComplete}
      onBravo={handleBravo}
    />
  );
}

type BoardProps = {
  words: readonly MemoryWord[];
  random: Random;
  /** After "Igraj ponovo" the focus was on a button that is gone. */
  shouldFocusFirstOnMount: boolean;
  /** Called when every pair is found, with the number of pairs. */
  onComplete: (pairs: number) => void;
  /** Called once the last pair has shown, and its word has been said. */
  onBravo: () => void;
};

// One round: the cards, dealt once, when the board mounts. The board waits
// until the dealt pictures are loaded and decoded (#206), showing card-shaped
// blocks meanwhile, so a card never turns to an empty face.
function Board({
  words,
  random,
  shouldFocusFirstOnMount,
  onComplete,
  onBravo,
}: BoardProps) {
  const tActivities = useTranslations("activities");
  const [state, dispatch] = useReducer(
    memoryReducer,
    undefined,
    () => createMemoryGame(words, random) ?? NO_GAME,
  );
  const missShowing = isMissShowing(state);
  const complete = isComplete(state);
  const pairs = state.cards.length / 2;

  // A counting word shows its numeral (#374): no picture to wait for.
  const isReady = useWordPicturesReady(
    state.cards
      .filter((card) => wordNumeral(card.number) === null)
      .map((card) => ({
        src: card.imageUrl,
        src512: card.imageUrl512,
      })),
    CARD_SIZES,
  );

  useEffect(() => {
    if (!missShowing) {
      return;
    }
    const timer = setTimeout(
      () => dispatch({ type: "hide-miss" }),
      MISS_DELAY_MS,
    );
    return () => clearTimeout(timer);
  }, [missShowing]);

  useEffect(() => {
    if (complete) {
      onComplete(pairs);
    }
  }, [complete, pairs, onComplete]);

  // A found pair's word is said (#407); the child can go on turning cards,
  // and the next pair's word cuts it short. The last pair waits for it before
  // "Bravo!".
  const lastFound = state.cards.find(
    ({ wordId }) => wordId === state.matched.at(-1),
  );
  const unlockSound = useRightWordSound(
    lastFound === undefined
      ? null
      : { key: state.matched.length, audioUrl: lastFound.audioUrl },
    complete ? { delayMs: BRAVO_DELAY_MS, onDone: onBravo } : undefined,
  );

  const boardRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (isReady && shouldFocusFirstOnMount) {
      boardRef.current?.querySelector("button")?.focus();
    }
    // Only once the cards are on screen: a new deal is a new board.
    // eslint-disable-next-line react-hooks/exhaustive-deps -- see above
  }, [isReady]);

  if (state.cards.length === 0) {
    return null;
  }

  if (!isReady) {
    return <BoardSkeleton count={state.cards.length} />;
  }

  const found = state.matched.length;
  return (
    <div className={cn(fredoka.className, BOARD_FRAME, "text-kid-ink")}>
      <PairsFound total={pairs} found={found} />
      <div
        ref={boardRef}
        role="group"
        aria-label={tActivities("memory")}
        className={BOARD_GRID}
      >
        {state.cards.map((card, index) => (
          <Card
            key={card.id}
            card={card}
            position={index + 1}
            face={cardFace(state, card.id)}
            locked={missShowing}
            onFlip={() => {
              unlockSound(card.audioUrl);
              dispatch({ type: "flip", cardId: card.id });
            }}
          />
        ))}
      </div>
    </div>
  );
}

type PairsFoundProps = {
  /** The board's pairs: one marker each. */
  total: number;
  /** The pairs found so far: their markers are filled. */
  found: number;
};

// Above the board, a marker per pair, filled with a star as each pair is
// found (#340), so the child sees how many are left. The row is decorative;
// a status line says "2 od 6 parova" once per new pair, as the cards already
// say "…, par pronađen" when they turn.
function PairsFound({ total, found }: PairsFoundProps) {
  const t = useTranslations("games.memory");
  return (
    <>
      <div
        aria-hidden="true"
        data-testid="memory-pairs"
        className="flex shrink-0 items-center justify-center gap-2"
      >
        {Array.from({ length: total }, (_, pair) =>
          pair < found ? (
            // A plain img: the kit's star icon is a small same-origin SVG.
            // eslint-disable-next-line @next/next/no-img-element
            <img
              key={pair}
              data-found="true"
              src="/learner/icon-star.svg"
              alt=""
              className={PAIR_MARKER}
            />
          ) : (
            <span
              key={pair}
              data-found="false"
              className={cn(
                PAIR_MARKER,
                "rounded-full border-3 border-kid-line bg-white",
              )}
            />
          ),
        )}
      </div>
      <p role="status" className="sr-only">
        {found > 0 ? t("pairsFound", { found, total }) : null}
      </p>
    </>
  );
}

type CardProps = {
  card: MemoryCard;
  /** The card's place on the board, from 1: its name while face down. */
  position: number;
  face: CardFace;
  /** A miss is showing: no card turns until it is turned back. */
  locked: boolean;
  onFlip: () => void;
};

// Both sides of a card, back to back on a part that turns about its upright
// axis. The turn animates only when the device allows motion; with
// `prefers-reduced-motion` the picture simply appears. The picture is on the
// board from the start, so it shows the moment the card turns.
//
// Only a face-down card turns, and none while a miss shows. A card that cannot
// turn stays focusable (aria-disabled), so the keyboard focus is not lost.
function Card({ card, position, face, locked, onFlip }: CardProps) {
  const disabled = locked || face !== "down";
  return (
    <button
      type="button"
      aria-disabled={disabled}
      onClick={disabled ? undefined : onFlip}
      className={cn(
        "min-h-0 rounded-kid-lg [perspective:60rem] aria-disabled:cursor-default",
        // A found pair pops once, its two cards together (#340).
        face === "matched" && "motion-safe:animate-pop",
        FOCUS_RING,
      )}
    >
      <span
        aria-hidden="true"
        className={cn(
          "relative block size-full [transform-style:preserve-3d]",
          "motion-safe:transition-transform motion-safe:duration-300",
          face !== "down" && "[transform:rotateY(180deg)]",
        )}
      >
        <span className="absolute inset-0 flex items-center justify-center rounded-kid-lg border-3 border-kid-ink bg-kid-sea text-5xl font-semibold text-kid-ink shadow-raised-4 [backface-visibility:hidden]">
          ?
        </span>
        <span
          className={cn(
            "absolute inset-0 flex flex-col rounded-kid-lg border-3 bg-white p-2 [backface-visibility:hidden] [transform:rotateY(180deg)]",
            face === "matched"
              ? "border-kid-green shadow-raised-4"
              : "border-kid-line shadow-raised-line-4",
          )}
        >
          {/* No letter on a placeholder: the pair is two of the same picture. */}
          <WordImage
            src={card.imageUrl}
            src512={card.imageUrl512}
            sizes={CARD_SIZES}
            placeholderId={card.wordId}
            numeral={wordNumeral(card.number)}
            withInitial={false}
            className="min-h-0 w-full flex-1 object-contain"
            placeholderClassName="rounded-kid"
          />
          {face === "matched" && (
            <span
              lang={CONTENT_LANG}
              className="text-center text-xl font-semibold md:text-2xl"
            >
              {card.text.toLocaleLowerCase(CONTENT_LANG)}
            </span>
          )}
        </span>
      </span>
      <span className="sr-only">
        <CardLabel card={card} position={position} face={face} />
      </span>
    </button>
  );
}

type BoardSkeletonProps = {
  /** How many cards the board will have. */
  count: number;
};

// The board while its pictures load: a block for each card, where the cards
// will be. Marked busy, it says "Loading…" once to screen readers.
function BoardSkeleton({ count }: BoardSkeletonProps) {
  const t = useTranslations("common");
  return (
    <div aria-busy="true" className={BOARD_FRAME}>
      {/* The pairs row's height, so the board does not move when it comes. */}
      <span aria-hidden="true" className={cn(PAIR_MARKER, "shrink-0")} />
      <span role="status" className="sr-only">
        {t("loading")}
      </span>
      <div className={BOARD_GRID}>
        {Array.from({ length: count }, (_, index) => (
          <span
            key={index}
            aria-hidden="true"
            data-testid="memory-card-skeleton"
            className="min-h-0 animate-pulse rounded-kid-lg border-3 border-kid-line bg-surface-sunken"
          />
        ))}
      </div>
    </div>
  );
}

type CardLabelProps = Pick<CardProps, "card" | "position" | "face">;

// What a screen reader hears: where a face-down card is, and what a turned
// card shows, so the game can be played without seeing the pictures. The word
// is Montenegrin on any screen (ADR 0011), so it is marked, which a label
// attribute cannot be.
function CardLabel({ card, position, face }: CardLabelProps) {
  const t = useTranslations("games.memory");
  switch (face) {
    case "down":
      return t("cardDown", { position });
    case "up":
      return <Word>{card.text}</Word>;
    case "matched":
      return t.rich("cardFound", {
        text: card.text,
        word: (text) => <Word>{text}</Word>,
      });
  }
}
