import { act } from "@testing-library/react";
import { vi } from "vitest";

/** jsdom's audio, stubbed: what played, and a way to end it. */
export type AudioStub = {
  /** The recordings played, in order. The muted play that unlocks iOS is left out. */
  played: string[];
  /** The recording on the go reaches its end. */
  ended: () => void;
  /** The recording on the go is heard at last, with `startsLate`. */
  started: () => void;
  /** The recordings played muted: the unlocking tap's, in a game. */
  playedMuted: string[];
  /** play(), for a test that counts its calls. */
  play: ReturnType<typeof vi.spyOn>;
  /** pause(), for a test that checks the sound stops. */
  pause: ReturnType<typeof vi.spyOn>;
};

// The word recordings (#397, #407). jsdom plays nothing: play() records the
// file it was asked for and is heard at once ("playing"), and a test ends a
// recording with `ended()`. With `startsLate`, as on a phone whose file loads
// only on the tap, a recording is heard only on `started()`. Undo with
// `vi.restoreAllMocks()`, after unmounting, which stops the sound.
export function stubAudio({ startsLate = false } = {}): AudioStub {
  const played: string[] = [];
  const playedMuted: string[] = [];
  // Elements playing muted: the tap's unlock. One unmuted before it is
  // paused is heard, as when the lesson's first word goes on from Počni's.
  const playingMuted = new WeakSet<HTMLMediaElement>();
  const muted = Object.getOwnPropertyDescriptor(
    HTMLMediaElement.prototype,
    "muted",
  );
  vi.spyOn(HTMLMediaElement.prototype, "muted", "set").mockImplementation(
    function (this: HTMLMediaElement, value: boolean) {
      muted?.set?.call(this, value);
      if (!value && playingMuted.has(this)) {
        playingMuted.delete(this);
        played.push(this.getAttribute("src") ?? "");
      }
    },
  );
  const play = vi
    .spyOn(HTMLMediaElement.prototype, "play")
    .mockImplementation(function (this: HTMLMediaElement) {
      if (this.muted) {
        playingMuted.add(this);
        playedMuted.push(this.getAttribute("src") ?? "");
      } else {
        played.push(this.getAttribute("src") ?? "");
      }
      if (!startsLate) {
        this.dispatchEvent(new Event("playing"));
      }
      return Promise.resolve();
    });
  /** The game's one <audio> element, the `this` of its last play(). */
  const lastPlayed = () =>
    play.mock.contexts.at(-1) as HTMLMediaElement | undefined;
  const pause = vi
    .spyOn(HTMLMediaElement.prototype, "pause")
    .mockImplementation(function (this: HTMLMediaElement) {
      playingMuted.delete(this);
    });
  return {
    played,
    playedMuted,
    play,
    ended() {
      const audio = lastPlayed();
      act(() => {
        audio?.dispatchEvent(new Event("ended"));
      });
    },
    started() {
      const audio = lastPlayed();
      act(() => {
        audio?.dispatchEvent(new Event("playing"));
      });
    },
    pause,
  };
}
