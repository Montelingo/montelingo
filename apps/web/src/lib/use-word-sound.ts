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
   * With `heard`, the press starts that recording for real, unmuted, and the
   * `play` that follows at once goes on with it: on iOS, a loaded recording
   * started muted and then unmuted ends at once, unheard.
   */
  unlock: (url: string | null, options?: { heard?: boolean }) => void;
  /** Loads a recording ahead, so it starts at once. */
  prepare: (url: string) => void;
  /**
   * Plays a recording from its start. `onDone` runs once, when it ends or
   * cannot play, and never after `stop`. `onStart` runs once, when it is
   * heard: on a phone the file may load only now, a while after the call.
   */
  play: (url: string, onDone: () => void, onStart?: () => void) => void;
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
  const startRef = useRef<(() => void) | null>(null);
  const unlockedRef = useRef(false);
  const unlockingRef = useRef(false);
  // The tap's play(), which a play() of the same recording goes on with, and
  // whether the element is playing now.
  const unlockPlayRef = useRef<Promise<void> | null>(null);
  const playingRef = useRef(false);

  const sound = useMemo(() => {
    const element = () => {
      if (audioRef.current === null) {
        const audio = new Audio();
        audio.preload = "auto";
        const finish = () => {
          const done = doneRef.current;
          doneRef.current = null;
          startRef.current = null;
          done?.();
        };
        const start = () => {
          playingRef.current = true;
          const started = startRef.current;
          startRef.current = null;
          started?.();
        };
        const halt = () => {
          playingRef.current = false;
        };
        audio.addEventListener("ended", finish);
        audio.addEventListener("error", finish);
        audio.addEventListener("playing", start);
        for (const name of ["pause", "ended", "waiting", "emptied"]) {
          audio.addEventListener(name, halt);
        }
        audioRef.current = audio;
      }
      return audioRef.current;
    };

    return {
      unlock(url: string | null, { heard = false } = {}) {
        if (unlockedRef.current || url === null) {
          return;
        }
        unlockedRef.current = true;
        const audio = element();
        if (audio.getAttribute("src") === null) {
          audio.src = url;
        }
        audio.muted = !heard;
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
        const started = audio.play() ?? null;
        unlockPlayRef.current = started;
        void started?.then(settle, settle);
      },
      prepare(url: string) {
        load(element(), url);
      },
      play(url: string, onDone: () => void, onStart?: () => void) {
        const audio = element();
        // The tap's play of this very recording, just starting: it goes on,
        // heard, with no second play(). On iOS a second play() of a recording
        // already loaded leaves it silent: stuck at 0:00, or ended there.
        const unlocking =
          unlockingRef.current && audio.getAttribute("src") === url;
        unlockingRef.current = false;
        audio.muted = false;
        doneRef.current = onDone;
        startRef.current = onStart ?? null;
        load(audio, url);
        if (!unlocking) {
          audio.currentTime = 0;
        }
        const started = unlocking ? unlockPlayRef.current : audio.play();
        if (unlocking && playingRef.current) {
          // Heard already: its "playing" came before this call.
          startRef.current = null;
          onStart?.();
        }
        void started?.catch(() => {
          // Refused (no tap yet) or failed: it goes on in silence.
          if (doneRef.current === onDone) {
            doneRef.current = null;
            startRef.current = null;
            onDone();
          }
        });
      },
      stop() {
        doneRef.current = null;
        startRef.current = null;
        audioRef.current?.pause();
      },
    };
  }, []);

  // Silence when the lesson or game leaves the screen.
  useEffect(() => () => sound.stop(), [sound]);

  return useMemo(() => ({ on, ...sound }), [on, sound]);
}
