"use client";

import { useTranslations } from "next-intl";
import { PauseIcon, PlayIcon } from "@heroicons/react/24/solid";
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

import { BIG_BUTTON } from "@/components/ui/kid-styles";
import { WordImage, wordImageSrcSet } from "@/components/ui/WordImage";
import { BravoScreen } from "@/features/games";
import { SoundToggle } from "@/features/map";
import { CONTENT_LANG, wordNumeral } from "@/features/map/edge";
import { cn } from "@/lib/cn";
import { fredoka } from "@/lib/fonts";
import { SETTLE_DELAY_MS } from "@/lib/use-settled";
import { useWordSound, type WordSound } from "@/lib/use-word-sound";

import {
  CARD_MS,
  currentCard,
  INITIAL_LESSON,
  isLastCard,
  type LessonAction,
  type LessonPhase,
  lessonReducer,
  type LessonState,
  type LessonWord,
  SOUND_GRACE_TICKS,
  SOUND_START_TICKS,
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
   * Called once, when the child reaches the last card, the last word: the
   * lesson then counts as seen (ADR 0006), whether or not they go on to the
   * "Bravo!" screen. Pausing or watching again does not call it a second
   * time.
   */
  onFinished?: () => void;
  /**
   * Shown on the "Bravo!" screen when the lesson did not save, with its
   * retry: the route's, since the lesson does no fetching.
   */
  saveNotice?: ReactNode;
};

/** The play button's words and icon in each phase: Start, Pause, Go on. */
const PLAY_BUTTON: Record<
  LessonPhase,
  { label: "start" | "pause" | "resume"; Icon: typeof PlayIcon; fill: string }
> = {
  ready: { label: "start", Icon: PlayIcon, fill: "bg-kid-yellow" },
  playing: { label: "pause", Icon: PauseIcon, fill: "bg-white" },
  paused: { label: "resume", Icon: PlayIcon, fill: "bg-kid-yellow" },
};

/**
 * How long the "Bravo!" buttons ignore presses after the screen appears, so a
 * tap meant for the lesson presses neither.
 */
export { SETTLE_DELAY_MS };

/**
 * How wide the card's picture shows: nearly the screen's width in portrait,
 * and its height in landscape, where the card is shorter than it is wide. On
 * a tablet or a phone that picks the 1024 px file, the lesson's.
 */
const PICTURE_SIZES = "(orientation: landscape) 70vh, 90vw";

// A chapter's lesson (ADR 0006, #350): one large card at a time, each word's
// picture alone and then the word alone, a second each once a grown-up taps
// Počni, then the games' "Bravo!" screen after the last word, whose "Igraj!"
// leads on to the first game. The copy is
// Montenegrin, so the lesson carries the content's language.
export function LessonCards({
  words,
  placeHref,
  nextHref,
  learnerName,
  onFinished,
  saveNotice,
}: LessonCardsProps) {
  const t = useTranslations("lesson");
  const count = words.length;
  // The reducer reads the current number of words, so it is never stale.
  const [state, dispatch] = useReducer(
    (current: LessonState, action: LessonAction) =>
      lessonReducer(current, action, count),
    INITIAL_LESSON,
  );
  const { finished } = state;
  const reachedLastCard = finished || isLastCard(state, count);
  // After "Pogledaj ponovo", the cards mount with the focus on Pauza.
  const [restarted, setRestarted] = useState(false);
  // Kept across "Pogledaj ponovo", so its unlocking tap still counts.
  const sound = useWordSound();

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
    <div className={cn(fredoka.className, "flex flex-1 flex-col text-kid-ink")}>
      {finished ? (
        <BravoScreen
          message={t("done")}
          placeHref={placeHref}
          learnerName={learnerName}
          reward={null}
          saveNotice={saveNotice}
          next={
            nextHref === undefined
              ? undefined
              : { label: t("play"), href: nextHref }
          }
          againLabel={t("watchAgain")}
          onPlayAgain={() => {
            sound.unlock(words[0]?.audioUrl ?? null);
            setRestarted(true);
            dispatch({ type: "restart" });
          }}
        />
      ) : (
        <LessonScreen
          words={words}
          state={state}
          dispatch={dispatch}
          focusPlayOnMount={restarted}
          sound={sound}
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
   * Gives the play button the focus on mount: after "Pogledaj ponovo", the
   * focus was on a button that is gone.
   */
  focusPlayOnMount: boolean;
  sound: WordSound;
};

/**
 * The picture card's recording, as the tick sees it: none playing, asked for
 * but not yet heard (its file still loading), playing within the card's
 * second, or holding the card past it until it ends. `ticks` counts the ticks
 * the card has waited past its second.
 */
type SoundHold =
  | { state: "idle" }
  | { state: "starting"; ticks: number }
  | { state: "holding"; ticks: number }
  | {
      state: "playing";
    };

// The cards themselves: picture 1, word 1, picture 2, word 2, and so on, a
// card a second (Doman's flash, #350) from Počni to the "Bravo!" screen after
// the last word. A picture card plays its word's recording, if it has one
// and the sound is on, and stays until it ends (#397, #406): the child hears
// the word while they look at the thing it names, and the word card is
// silent. One button starts, pauses
// and goes on, so a grown-up can stop
// on a word to read it aloud (and the moving lesson can be stopped, WCAG
// 2.2.2); the lesson pauses itself when the page is hidden. A row of dots
// shows the word, the same dot for its picture and its word. Mounted only
// while a card is on screen, so its timer and preloading stop on "Bravo!".
function LessonScreen({
  words,
  state,
  dispatch,
  focusPlayOnMount,
  sound,
}: LessonScreenProps) {
  const t = useTranslations("lesson");
  const tMap = useTranslations("map");
  const count = words.length;
  const card = currentCard(state, count);
  const word = words[card.wordIndex];
  const { phase } = state;
  const audioUrl = (sound.on ? word?.audioUrl : null) ?? null;
  // The next word's recording, which this word's word card loads.
  const nextAudioUrl =
    (sound.on ? words[card.wordIndex + 1]?.audioUrl : null) ?? null;

  // The picture card's recording, which the tick waits on.
  const hold = useRef<SoundHold>({ state: "idle" });
  // Bumped when a recording that held its card ends, or starts late: the
  // interval starts again, so the card that follows, or the picture with its
  // word now heard, gets its whole second.
  const [timerRun, setTimerRun] = useState(0);

  // A tick a second while it plays. The interval starts again at every Počni
  // and Nastavi, so each card gets its whole second, and Pauza clears it. A
  // tick before the picture's recording is heard holds the card until it
  // starts, for at most SOUND_START_TICKS more ticks; a tick while it plays
  // holds the card until it ends, for at most SOUND_GRACE_TICKS more ticks.
  // Past either, the lesson goes on without it.
  useEffect(() => {
    if (phase !== "playing") {
      return;
    }
    const timer = setInterval(() => {
      const current = hold.current;
      if (current.state === "starting") {
        if (current.ticks < SOUND_START_TICKS) {
          hold.current = { state: "starting", ticks: current.ticks + 1 };
          return;
        }
        hold.current = { state: "idle" };
        sound.stop();
      } else if (current.state === "playing") {
        hold.current = { state: "holding", ticks: 0 };
        return;
      }
      if (current.state === "holding") {
        if (current.ticks + 1 < SOUND_GRACE_TICKS) {
          hold.current = { state: "holding", ticks: current.ticks + 1 };
          return;
        }
        hold.current = { state: "idle" };
        sound.stop();
      }
      dispatch({ type: "tick" });
    }, CARD_MS);
    return () => clearInterval(timer);
  }, [phase, dispatch, timerRun, sound]);

  // The picture card plays its word's recording while the lesson plays, from
  // its start after Nastavi too; before Počni or while paused, it only loads
  // it. The word card loads the next word's, so it is there for the next
  // picture (Počni's unlock already has the first word's). A recording heard
  // only after the card's second gives the card its whole second from then,
  // so the child hears the word with its picture; one that ends after the
  // card's second lets the lesson go on at once.
  const { face, wordIndex } = card;
  useEffect(() => {
    if (face === "word") {
      if (nextAudioUrl !== null) {
        sound.prepare(nextAudioUrl);
      }
      return;
    }
    if (audioUrl === null) {
      return;
    }
    if (phase !== "playing") {
      sound.prepare(audioUrl);
      return;
    }
    hold.current = { state: "starting", ticks: 0 };
    sound.play(
      audioUrl,
      () => {
        const current = hold.current;
        const held =
          current.state === "holding" ||
          (current.state === "starting" && current.ticks > 0);
        hold.current = { state: "idle" };
        if (held) {
          dispatch({ type: "tick" });
          setTimerRun((run) => run + 1);
        }
      },
      () => {
        const current = hold.current;
        if (current.state !== "starting") {
          return;
        }
        hold.current = { state: "playing" };
        if (current.ticks > 0) {
          setTimerRun((run) => run + 1);
        }
      },
    );
    return () => {
      hold.current = { state: "idle" };
      sound.stop();
    };
  }, [audioUrl, nextAudioUrl, face, wordIndex, phase, sound, dispatch]);

  // A hidden page (another app, a locked tablet) pauses the lesson, so the
  // child does not come back to "Bravo!" having seen nothing.
  useEffect(() => {
    const pauseWhenHidden = () => {
      if (document.hidden) {
        dispatch({ type: "pause" });
      }
    };
    document.addEventListener("visibilitychange", pauseWhenHidden);
    return () =>
      document.removeEventListener("visibilitychange", pauseWhenHidden);
  }, [dispatch]);

  const playButtonRef = useRef<HTMLButtonElement>(null);
  // `focusPlayOnMount` never changes while the cards are on screen.
  useEffect(() => {
    if (focusPlayOnMount) {
      playButtonRef.current?.focus();
    }
  }, [focusPlayOnMount]);

  // Fetch the next word's picture while this word's picture or the word is on
  // screen, so it is there at once: the same file the card will choose. A
  // counting word shows its numeral (#374), so it has none to fetch.
  const upcoming = words[card.wordIndex + 1];
  if (upcoming?.imageUrl && wordNumeral(upcoming.number) === null) {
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
      <div className="relative min-h-0 flex-1 select-none overflow-hidden rounded-kid-lg border-3 border-kid-line bg-white shadow-raised-line-4">
        <div className="absolute inset-0 flex">
          {card.face === "picture" ? (
            <PictureCard
              key={word.id}
              word={word}
              isFirst={card.wordIndex === 0}
            />
          ) : (
            <WordText key={word.id} word={word} />
          )}
        </div>
      </div>

      {/* Announced when the card changes, as text: screen readers announce a
          live region's text, not a picture's name. */}
      <p role="status" className="sr-only">
        {t.rich("position", {
          text: word.text,
          index: card.wordIndex + 1,
          count,
          // The word is Montenegrin on any screen (ADR 0011).
          word: (text) => <span lang={CONTENT_LANG}>{text}</span>,
        })}
      </p>

      <div className="flex flex-col items-center gap-3 text-center">
        <CardDots count={count} current={card.wordIndex} />
        <p className="text-base font-medium text-kid-muted">{t("readAloud")}</p>
        <div className="flex w-full max-w-sm items-center justify-center gap-3">
          <PlayButton
            ref={playButtonRef}
            phase={phase}
            onPress={() => {
              // Počni or Nastavi on a picture starts its word, heard: the
              // card plays it at once, so the tap's play is that one.
              sound.unlock(audioUrl, {
                heard: face === "picture" && phase !== "playing",
              });
              dispatch({ type: phase === "playing" ? "pause" : "play" });
            }}
          />
          <SoundToggle label={tMap("sound")} />
        </div>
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
    <div
      role="img"
      aria-label={word.text}
      lang={CONTENT_LANG}
      className="absolute inset-4"
    >
      <WordImage
        src={word.imageUrl}
        src512={word.imageUrl512}
        sizes={PICTURE_SIZES}
        fetchPriority={isFirst ? "high" : undefined}
        placeholderId={`word-${word.number}`}
        numeral={wordNumeral(word.number)}
        withInitial={false}
        className="size-full object-contain"
        placeholderClassName="rounded-kid"
      />
    </div>
  );
}

// The word alone, in large lowercase letters, centred on the card. The
// longest words (11 letters, "narandžasta") fit on one line on the iPad mini
// in portrait; two-word ones wrap. On a phone the size follows the screen's
// width, so they fit there too.
function WordText({ word }: CardProps) {
  return (
    <p
      lang={CONTENT_LANG}
      className="m-auto text-balance break-words px-8 text-center text-[clamp(2rem,10vw,4.5rem)] font-semibold leading-tight md:text-8xl lg:text-9xl"
    >
      {word.text.toLocaleLowerCase(CONTENT_LANG)}
    </p>
  );
}

type CardDotsProps = {
  count: number;
  /** The word on screen, from 0, on its picture or its word card. */
  current: number;
};

// One dot per word, the current word's large and dark on both its cards.
// Hidden from screen readers, which hear "3 od 10" in the status line.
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

type PlayButtonProps = {
  ref: Ref<HTMLButtonElement>;
  phase: LessonPhase;
  onPress: () => void;
};

// Počni, then Pauza while it plays and Nastavi while it is paused: one wide
// button, its words and icon following the phase. A held Enter presses once:
// its repeats would otherwise pause and play again and again.
function PlayButton({ ref, phase, onPress }: PlayButtonProps) {
  const t = useTranslations("lesson");
  const { label, Icon, fill } = PLAY_BUTTON[phase];
  return (
    <button
      ref={ref}
      type="button"
      onClick={onPress}
      onKeyDown={(event) => {
        if (event.key === "Enter" && event.repeat) {
          event.preventDefault();
        }
      }}
      className={cn(BIG_BUTTON, "max-w-xs gap-3", fill)}
    >
      <Icon aria-hidden="true" className="size-8" />
      {t(label)}
    </button>
  );
}
