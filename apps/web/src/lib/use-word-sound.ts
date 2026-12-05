"use client";

import { useEffect, useMemo, useRef } from "react";

import { useSoundOn } from "@/lib/sound-setting";

export type WordSound = {
  /** Whether the app's sound is on (the sound button, lib/sound-setting). */
  on: boolean;
  /**
   * Call from a press (the lesson's Počni, a tap in a game), with the
   * recording that will play first. iOS plays sound only for an element that has played
   * once during a tap, so the first press plays it, muted, and stops it.
   */
  unlock: (url: string | null) => void;
  /** Loads a recording ahead, so it starts at once. */
  prepare: (url: string) => void;
  /**
   * Plays a recording from its start. `onDone` runs once, when it ends or
   * cannot play, and never after `stop`.
   */
  play: (url: string, onDone: () => void) => void;
  /** Stops the recording, without calling its `onDone`. */
  stop: () => void;
};

/** Points `audio` at `url`, which loads it, unless it is there already. */
function load(audio: HTMLAudioElement, url: string) {
  if (audio.getAttribute("src") !== url) {
    audio.src = url;
  }
}

// The word recordings (#397), for the lesson and the games (#407): one
// <audio> element for the whole lesson or game, so the tap that unlocked it
// on iOS counts for every word. The element is made on first use, in the
// browser only.
export function useWordSound(): WordSound {
  const on = useSoundOn();
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const doneRef = useRef<(() => void) | null>(null);
  const unlockedRef = useRef(false);
  const unlockingRef = useRef(false);

  const sound = useMemo(() => {
    const element = () => {
      if (audioRef.current === null) {
        const audio = new Audio();
        audio.preload = "auto";
        const finish = () => {
          const done = doneRef.current;
          doneRef.current = null;
          done?.();
        };
        audio.addEventListener("ended", finish);
        audio.addEventListener("error", finish);
        audioRef.current = audio;
      }
      return audioRef.current;
    };

    return {
      unlock(url: string | null) {
        if (unlockedRef.current || url === null) {
          return;
        }
        unlockedRef.current = true;
        const audio = element();
        if (audio.getAttribute("src") === null) {
          audio.src = url;
        }
        audio.muted = true;
        unlockingRef.current = true;
        const settle = () => {
          // A word that started playing meanwhile keeps playing, unmuted.
          if (unlockingRef.current) {
            audio.pause();
            unlockingRef.current = false;
          }
          audio.muted = false;
        };
        // jsdom's play() returns nothing.
        void audio.play()?.then(settle, settle);
      },
      prepare(url: string) {
        load(element(), url);
      },
      play(url: string, onDone: () => void) {
        const audio = element();
        unlockingRef.current = false;
        audio.muted = false;
        doneRef.current = onDone;
        load(audio, url);
        audio.currentTime = 0;
        void audio.play()?.catch(() => {
          // Refused (no tap yet) or failed: it goes on in silence.
          if (doneRef.current === onDone) {
            doneRef.current = null;
            onDone();
          }
        });
      },
      stop() {
        doneRef.current = null;
        audioRef.current?.pause();
      },
    };
  }, []);

  // Silence when the lesson or game leaves the screen.
  useEffect(() => () => sound.stop(), [sound]);

  return useMemo(() => ({ on, ...sound }), [on, sound]);
}
