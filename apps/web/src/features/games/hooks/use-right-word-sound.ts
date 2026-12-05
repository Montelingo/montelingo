"use client";

import { useEffect } from "react";

import { useWordSound } from "@/lib/use-word-sound";

/**
 * How long a game waits, at most, from a right answer before it goes on
 * without the recording: a little past the longest recordings (about 1.4 s),
 * so a slow or broken one never holds the game.
 */
export const SOUND_LIMIT_MS = 2500;

/** A right answer whose word is said: a new `key` says it again. */
export type RightWord = {
  /** Unique per right answer in one game: the round, or the pairs found. */
  key: number;
  audioUrl: string | null;
};

/** What comes after the word, when the game moves on by itself. */
export type AfterWord = {
  /** How long the answer shows, at least, before `onDone`. */
  delayMs: number;
  /** Called once, when the answer has shown and the recording ended. Keep it stable. */
  onDone: () => void;
};

// A game's right answer, said (#407): when `word` comes, its recording plays,
// if the sound is on and the word has one. With `after`, the game goes on
// once the answer has shown `delayMs` and the recording has ended, or after
// SOUND_LIMIT_MS whatever it does. A new word stops the last one. Returns
// `unlock`, for every tap in the game: iOS plays sound only for an element
// that has played during a tap, and the word plays a moment later, from an
// effect.
export function useRightWordSound(
  word: RightWord | null,
  after?: AfterWord,
): (url: string | null) => void {
  const sound = useWordSound();
  const key = word?.key ?? null;
  const url = sound.on ? (word?.audioUrl ?? null) : null;
  const delayMs = after?.delayMs ?? 0;
  const onDone = after?.onDone;

  useEffect(() => {
    if (key === null) {
      return;
    }
    let isShown = false;
    let isHeard = url === null;
    let isGone = false;
    const goOn = () => {
      if (onDone !== undefined && !isGone) {
        isGone = true;
        onDone();
      }
    };
    const goOnIfDone = () => {
      if (isShown && isHeard) {
        goOn();
      }
    };
    const timers =
      onDone === undefined
        ? []
        : [
            setTimeout(() => {
              isShown = true;
              goOnIfDone();
            }, delayMs),
            setTimeout(goOn, Math.max(delayMs, SOUND_LIMIT_MS)),
          ];
    if (url !== null) {
      sound.play(url, () => {
        isHeard = true;
        goOnIfDone();
      });
    }
    return () => {
      timers.forEach(clearTimeout);
      sound.stop();
    };
  }, [key, url, delayMs, onDone, sound]);

  return sound.unlock;
}
