"use client";

import { ArrowLeftIcon, ArrowRightIcon } from "@heroicons/react/24/solid";
import {
  type Dispatch,
  type ReactNode,
  type Ref,
  useEffect,
  useReducer,
  useRef,
  useState,
} from "react";
import { preload } from "react-dom";

import { FOCUS_RING } from "@/components/ui/kid-styles";
import { WordImage, wordImageSrcSet } from "@/components/ui/WordImage";
import { BACK_TO_PLACE, BravoScreen } from "@/features/games";
import { CONTENT_LANG } from "@/features/map/edge";
import { cn } from "@/lib/cn";
import { fredoka } from "@/lib/fonts";
import { SETTLE_DELAY_MS } from "@/lib/use-settled";

import { useCardSwipe } from "../hooks/use-card-swipe";
import { useLessonKeys } from "../hooks/use-lesson-keys";
import {
  cardIndex,
  cardPositionLabel,
  INITIAL_LESSON,
  isFirstCard,
  isLastCard,
  type LessonAction,
  LESSON_MODES,
  type LessonMode,
  lessonReducer,
  type LessonState,
  type LessonWord,
} from "../model/lesson";

export type LessonCardsProps = {
  /**
   * The chapter's words, in recording order. The lesson keeps its place while
   * it is on screen, so a new chapter needs a new `key`.
   */
  words: readonly LessonWord[];
  /** The place's screen, where "Nazad na mjesto" leads after the last card. */
  placeHref: string;
  /**
   * The chapter's first game, where the "Bravo!" screen's yellow "Igraj!"
   * leads (#342). Without it, the way back to the place takes the yellow.
   */
  nextHref?: string;
  /** The learner's name, for "Bravo, Mia!". Without it, "Bravo!". */
  learnerName?: string;
  /**
   * Called once, when the child reaches the last card in either mode: the
   * lesson then counts as seen (ADR 0006), whether or not they go on to the
   * "Bravo!" screen. Going back and forth or watching again does not call it
   * a second time.
   */
  onFinished?: () => void;
  /**
   * Shown on the "Bravo!" screen when the lesson did not save, with its
   * retry: the route's, since the lesson does no fetching.
   */
  saveNotice?: ReactNode;
};

/** What the lesson's "Bravo!" says: every word seen, the games are next. */
export const LESSON_DONE = "Sad je vrijeme za igru!";

/** The lesson's step forward, to the chapter's first game. */
const PLAY = "Igraj!";

/** Watches the lesson again, from its first card. */
const WATCH_AGAIN = "Pogledaj ponovo";

const MODE_LABELS: Record<LessonMode, string> = {
  pictures: "Slike",
  words: "Riječi",
};

/**
 * How long the "Bravo!" buttons ignore presses after the screen appears. A
 * child tapping quickly through the cards would otherwise press one with the
 * tap after the last card.
 */
export { SETTLE_DELAY_MS };

/**
 * How wide the card's picture shows: nearly the screen's width in portrait,
 * and its height in landscape, where the card is shorter than it is wide. On
 * a tablet or a phone that picks the 1024 px file, the lesson's.
 */
const PICTURE_SIZES = "(orientation: landscape) 70vh, 90vw";

// A chapter's lesson (ADR 0006): one large card, the picture alone or the word
// alone, then the games' "Bravo!" screen after the last card, whose "Igraj!"
// leads on to the first game. The copy is Montenegrin, so the lesson carries
// the content's language.
export function LessonCards({
  words,
  placeHref,
  nextHref,
  learnerName,
  onFinished,
  saveNotice,
}: LessonCardsProps) {
  const count = words.length;
  // The reducer reads the current number of words, so it is never stale.
  const [state, dispatch] = useReducer(
    (current: LessonState, action: LessonAction) =>
      lessonReducer(current, action, count),
    INITIAL_LESSON,
  );
  const { finished } = state;
  const reachedLastCard = finished || isLastCard(state, count);
  // After "Pogledaj ponovo", the cards mount with the focus on Next.
  const [restarted, setRestarted] = useState(false);

  // The lesson is reported once per visit, however often it is watched again.
  const reported = useRef(false);
  useEffect(() => {
    // Marked only when called, so a callback passed in late still runs.
    if (reachedLastCard && !reported.current && onFinished !== undefined) {
      reported.current = true;
      onFinished();
    }
  }, [reachedLastCard, onFinished]);

  if (count === 0) {
    return null;
  }

  return (
    <div
      lang={CONTENT_LANG}
      className={cn(fredoka.className, "flex flex-1 flex-col text-kid-ink")}
    >
      {finished ? (
        <BravoScreen
          message={LESSON_DONE}
          placeHref={placeHref}
          backLabel={BACK_TO_PLACE}
          learnerName={learnerName}
          reward={null}
          saveNotice={saveNotice}
          next={
            nextHref === undefined ? undefined : { label: PLAY, href: nextHref }
          }
          againLabel={WATCH_AGAIN}
          onPlayAgain={() => {
            setRestarted(true);
            dispatch({ type: "restart" });
          }}
        />
      ) : (
        <LessonScreen
          words={words}
          state={state}
          dispatch={dispatch}
          focusNextOnMount={restarted}
        />
      )}
    </div>
  );
}

type LessonScreenProps = {
  words: readonly LessonWord[];
  state: LessonState;
  dispatch: Dispatch<LessonAction>;
  /**
   * Gives Next the focus on mount: after "Pogledaj ponovo", the focus was on a
   * button that is gone.
   */
  focusNextOnMount: boolean;
};

// The cards themselves. A switch starts again from the first card (the second
// when the first is the word just shown), so a picture is never followed by
// its word. A row of dots shows the card; Next on the last card ends the
// lesson. Mounted only while a card is on screen, so its swipe, arrow keys and
// preloading stop on the "Bravo!" screen.
function LessonScreen({
  words,
  state,
  dispatch,
  focusNextOnMount,
}: LessonScreenProps) {
  const count = words.length;
  const index = cardIndex(state, count);
  const word = words[index];
  const next = () => dispatch({ type: "next" });
  const back = () => dispatch({ type: "back" });
  const swipe = useCardSwipe(next, back);
  useLessonKeys(dispatch);

  const nextButtonRef = useRef<HTMLButtonElement>(null);
  // `focusNextOnMount` never changes while the cards are on screen.
  useEffect(() => {
    if (focusNextOnMount) {
      nextButtonRef.current?.focus();
    }
  }, [focusNextOnMount]);

  // Fetch the next picture while this one is on screen, so it is there at
  // once: the same file the card will choose.
  const upcoming = words[index + 1];
  if (state.mode === "pictures" && upcoming?.imageUrl) {
    preload(upcoming.imageUrl, {
      as: "image",
      imageSrcSet: wordImageSrcSet({
        src: upcoming.imageUrl,
        src512: upcoming.imageUrl512,
      }),
      imageSizes: PICTURE_SIZES,
    });
  }

  if (word === undefined) {
    return null;
  }

  return (
    <div className="flex flex-1 flex-col gap-4">
      <div
        role="group"
        aria-label="Prikaz"
        className="flex self-center rounded-full border-3 border-kid-ink bg-white p-1 shadow-raised-4"
      >
        {LESSON_MODES.map((mode) => (
          <button
            key={mode}
            type="button"
            aria-pressed={state.mode === mode}
            onClick={() => dispatch({ type: "mode", mode })}
            className={cn(
              "min-h-touch-lg min-w-32 rounded-full px-6 text-xl font-semibold",
              "aria-pressed:bg-kid-yellow aria-[pressed=false]:hover:bg-kid-fog",
              FOCUS_RING,
            )}
          >
            {MODE_LABELS[mode]}
          </button>
        ))}
      </div>

      {/* eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions -- a tap on the card is a pointer-only Next; on the keyboard, Next is the button and the right arrow key */}
      <div
        {...swipe.handlers}
        onClick={swipe.onClick}
        className="relative min-h-0 flex-1 cursor-pointer touch-pan-y select-none overflow-hidden rounded-kid-lg border-3 border-kid-line bg-white shadow-raised-line-4"
      >
        <div className="absolute inset-0 flex">
          {state.mode === "pictures" ? (
            <PictureCard key={word.id} word={word} isFirst={index === 0} />
          ) : (
            <WordText key={word.id} word={word} />
          )}
        </div>
      </div>

      {/* Announced when the card changes, as text: screen readers announce a
          live region's text, not a picture's name. */}
      <p role="status" className="sr-only">
        {word.text}, {cardPositionLabel(state, count)}
      </p>

      <div className="flex items-center justify-between gap-4">
        <NavButton
          label="Nazad"
          disabled={isFirstCard(state, count)}
          onPress={back}
        >
          <ArrowLeftIcon aria-hidden="true" className="size-9" />
        </NavButton>
        <div className="flex min-w-0 flex-col items-center gap-2 text-center">
          <CardDots count={count} current={index} />
          <p className="text-base font-medium text-kid-muted">
            Pročitajte djetetu svaku riječ naglas.
          </p>
        </div>
        {/* On the last card, Next ends the lesson. */}
        <NavButton ref={nextButtonRef} label="Dalje" onPress={next} primary>
          <ArrowRightIcon aria-hidden="true" className="size-9" />
        </NavButton>
      </div>
    </div>
  );
}

type CardProps = {
  word: LessonWord;
};

type PictureCardProps = CardProps & {
  /** The card the lesson opens on: its picture is fetched first. */
  isFirst: boolean;
};

// The picture alone, as large as the card allows, never cropped. Its name is
// the word, so a screen reader hears what the child sees; nothing is written,
// not even a letter on the placeholder.
function PictureCard({ word, isFirst }: PictureCardProps) {
  return (
    <div role="img" aria-label={word.text} className="absolute inset-4">
      <WordImage
        src={word.imageUrl}
        src512={word.imageUrl512}
        sizes={PICTURE_SIZES}
        fetchPriority={isFirst ? "high" : undefined}
        placeholderId={`word-${word.number}`}
        withInitial={false}
        className="size-full object-contain"
        placeholderClassName="rounded-kid"
      />
    </div>
  );
}

// The word alone, in large lowercase letters, centred on the card. The
// longest words (11 letters, "narandžasta") fit on one line on the iPad mini
// in portrait; two-word ones wrap.
function WordText({ word }: CardProps) {
  return (
    <p className="m-auto text-balance break-words px-8 text-center text-7xl font-semibold leading-tight md:text-8xl lg:text-9xl">
      {word.text.toLocaleLowerCase(CONTENT_LANG)}
    </p>
  );
}

type CardDotsProps = {
  count: number;
  /** The card on screen, from 0. */
  current: number;
};

// One dot per card, the current one large and dark. Hidden from screen
// readers, which hear "3 od 10" in the status line.
function CardDots({ count, current }: CardDotsProps) {
  return (
    <div
      aria-hidden="true"
      data-testid="lesson-dots"
      className="flex flex-wrap items-center justify-center gap-2"
    >
      {Array.from({ length: count }, (_, dot) => (
        <span
          key={dot}
          data-current={dot === current}
          className={cn(
            "size-3 rounded-full transition motion-reduce:transition-none",
            dot === current
              ? "scale-150 bg-kid-ink"
              : "border-2 border-kid-muted bg-white",
          )}
        />
      ))}
    </div>
  );
}

type NavButtonProps = {
  ref?: Ref<HTMLButtonElement>;
  label: string;
  disabled?: boolean;
  onPress: () => void;
  primary?: boolean;
  children: ReactNode;
};

// Next and Back: big round buttons. Back stays focusable on the first card
// (aria-disabled), so the keyboard focus is not lost when it stops working.
// A held Enter presses once: its repeats would otherwise run through the cards.
function NavButton({
  ref,
  label,
  disabled = false,
  onPress,
  primary = false,
  children,
}: NavButtonProps) {
  return (
    <button
      ref={ref}
      type="button"
      aria-label={label}
      aria-disabled={disabled}
      onClick={disabled ? undefined : onPress}
      onKeyDown={(event) => {
        if (event.key === "Enter" && event.repeat) {
          event.preventDefault();
        }
      }}
      className={cn(
        "inline-flex size-touch-xl items-center justify-center rounded-full border-3 border-kid-ink shadow-raised-4",
        primary ? "bg-kid-yellow" : "bg-white",
        "aria-disabled:cursor-default aria-disabled:opacity-40 aria-disabled:shadow-none",
        FOCUS_RING,
      )}
    >
      {children}
    </button>
  );
}
