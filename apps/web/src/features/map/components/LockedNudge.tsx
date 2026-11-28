"use client";

import {
  createContext,
  type ReactNode,
  use,
  useLayoutEffect,
  useRef,
  useState,
} from "react";

import { FOCUS_RING } from "@/components/ui/kid-styles";
import { cn } from "@/lib/cn";

// A locked game's answer to a tap (#343): the card wiggles, the lesson's card
// bounces once to show where to go, and screen readers hear why the game is
// shut. The area, the locked cards and the lesson's card are drawn on the
// server; only these wrappers run in the browser, and they share the taps.

type Taps = { count: number; tap: () => void };

const TapsContext = createContext<Taps>({ count: 0, tap: () => {} });

type LockedNudgeAreaProps = {
  /** What a tap on a locked card says, such as "First watch the lesson". */
  message: string;
  children: ReactNode;
};

/** Counts the taps on its locked cards, and says `message` at each one. */
export function LockedNudgeArea({ message, children }: LockedNudgeAreaProps) {
  const [count, setCount] = useState(0);
  return (
    <TapsContext value={{ count, tap: () => setCount((taps) => taps + 1) }}>
      {children}
      {/* Always mounted, so screen readers are already watching it. Each tap
          inserts a new node, which announces a repeated message again. */}
      <span role="status" className="sr-only">
        {count > 0 ? <span key={count}>{message}</span> : null}
      </span>
    </TapsContext>
  );
}

type LockedCardProps = {
  /** The card's look. */
  className: string;
  children: ReactNode;
};

/**
 * A locked card: focusable and pressable, but it never navigates
 * (`aria-disabled`). A press wiggles it, or flashes it where motion is off.
 */
export function LockedCard({ className, children }: LockedCardProps) {
  const { tap } = use(TapsContext);
  const [taps, setTaps] = useState(0);
  const ref = useReplayedAnimation<HTMLButtonElement>(taps);
  return (
    <button
      ref={ref}
      type="button"
      aria-disabled="true"
      onClick={() => {
        setTaps((count) => count + 1);
        tap();
      }}
      // A held Enter presses once: its repeats would wiggle without end.
      onKeyDown={(event) => {
        if (event.key === "Enter" && event.repeat) {
          event.preventDefault();
        }
      }}
      className={cn(
        className,
        "cursor-default text-left",
        taps > 0 &&
          "motion-safe:animate-wiggle motion-reduce:animate-locked-flash",
        FOCUS_RING,
      )}
    >
      {children}
    </button>
  );
}

/** The card to go to instead: it bounces once at every tap on a locked card. */
export function NudgeTarget({ children }: { children: ReactNode }) {
  const { count } = use(TapsContext);
  const ref = useReplayedAnimation<HTMLDivElement>(count);
  return (
    <div
      ref={ref}
      data-nudge={count > 0 ? "true" : undefined}
      className={cn(
        "flex w-full min-w-0 rounded-kid-lg",
        count > 0 &&
          "motion-safe:animate-nudge motion-reduce:animate-locked-flash",
      )}
    >
      {children}
    </div>
  );
}

// Plays the element's animation again each time `count` goes up, even while
// it is still playing: dropping the animation for one style recalculation
// (the forced layout) and restoring it starts it again, without remounting
// what is inside.
function useReplayedAnimation<T extends HTMLElement>(count: number) {
  const ref = useRef<T>(null);
  useLayoutEffect(() => {
    const element = ref.current;
    if (count === 0 || element === null) {
      return;
    }
    element.style.animation = "none";
    void element.offsetWidth;
    element.style.animation = "";
  }, [count]);
  return ref;
}
