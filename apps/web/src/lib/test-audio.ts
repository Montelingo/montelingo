import { act } from "@testing-library/react";
import { vi } from "vitest";

/** jsdom's audio, stubbed: what played, and a way to end it. */
export type AudioStub = {
  /** The recordings played, in order. The muted play that unlocks iOS is left out. */
  played: string[];
  /** The recording on the go reaches its end. */
  ended: () => void;
  /** pause(), for a test that checks the sound stops. */
  pause: ReturnType<typeof vi.spyOn>;
};

// The word recordings (#397, #407). jsdom plays nothing: play() records the
// file it was asked for, and a test ends a recording with `ended()`. Undo
// with `vi.restoreAllMocks()`, after unmounting, which stops the sound.
export function stubAudio(): AudioStub {
  const played: string[] = [];
  const play = vi
    .spyOn(HTMLMediaElement.prototype, "play")
    .mockImplementation(function (this: HTMLMediaElement) {
      if (!this.muted) {
        played.push(this.getAttribute("src") ?? "");
      }
      return Promise.resolve();
    });
  const pause = vi
    .spyOn(HTMLMediaElement.prototype, "pause")
    .mockImplementation(() => undefined);
  return {
    played,
    ended() {
      // The game's one <audio> element, the `this` of its last play().
      const audio = play.mock.contexts.at(-1) as HTMLMediaElement | undefined;
      act(() => {
        audio?.dispatchEvent(new Event("ended"));
      });
    },
    pause,
  };
}
