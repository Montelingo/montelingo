import { ArrowRightIcon } from "@heroicons/react/24/solid";
import Link from "next/link";

import { FOCUS_RING } from "@/components/ui/kid-styles";
import {
  TileBadge,
  type TileState,
  type TileStateStyle,
} from "@/components/ui/TileBadge";
import { cn } from "@/lib/cn";
import { fredoka } from "@/lib/fonts";

import { LockedCard } from "./LockedNudge";

type ActivityCardProps = {
  /** The lesson's or the game's name. */
  title: string;
  /** Its own picture, whatever its state. */
  ActivityIcon: TileStateStyle["Icon"];
  /** The fill behind its picture while it can be opened. */
  fill: string;
  /** The tile state its badge is drawn in, so states read like the map's. */
  state: TileState;
  /** The state's words, such as "First watch the lesson". */
  label: string;
  /** Replaces the badge's icon, such as a star for a completed game. */
  Icon?: TileStateStyle["Icon"];
  /** Its screen, or `null` when it is locked: the card then never navigates. */
  href: string | null;
  /**
   * Marks the card as the chapter's next step: a pulsing yellow halo and a
   * "Next" ribbon, like the map's next place.
   */
  isNext?: boolean;
};

/** The next card's ribbon, and the end of its accessible name. */
export const NEXT_ACTIVITY_LABEL = "Next";

// One of a chapter's lesson and games, as a big card: its picture, its name
// and its state as a badge, so the state never rests on colour alone. A card
// that opens is a raised link; one that cannot is flat and dashed, and a tap
// on it wiggles it and nudges the lesson (LockedNudge, #343).
// A row on a phone, a column from the `sm` width, where three fit side by side.
// The next step's halo pulses only where motion is allowed; its ribbon and
// its name say "Next" either way, so it never rests on movement or colour.
export function ActivityCard({
  title,
  ActivityIcon,
  fill,
  state,
  label,
  Icon,
  href,
  isNext = false,
}: ActivityCardProps) {
  const className = cn(
    fredoka.className,
    "relative flex w-full items-center gap-4 rounded-kid-lg border-3 p-4 sm:flex-col sm:text-center",
    href === null
      ? "border-dashed border-kid-muted bg-kid-fog text-kid-muted"
      : "border-kid-ink bg-white text-kid-ink shadow-raised-4",
  );
  const content = (
    <>
      <span
        aria-hidden="true"
        className={cn(
          "flex size-16 shrink-0 items-center justify-center rounded-full border-3",
          href === null
            ? "border-kid-line bg-white"
            : cn("border-kid-ink", fill),
        )}
      >
        <ActivityIcon className="size-9" />
      </span>
      <span className="flex min-w-0 flex-col items-start gap-1.5 sm:items-center">
        <span className="text-2xl font-semibold">{title}</span>
        {/* A pause before the state, for screen readers; the layout shows it. */}
        <span className="sr-only">, </span>
        <TileBadge state={state} label={label} Icon={Icon} />
      </span>
      {isNext ? <NextMark /> : null}
    </>
  );
  if (href === null) {
    return <LockedCard className={className}>{content}</LockedCard>;
  }
  return (
    <Link
      href={href}
      className={cn(className, "hover:bg-kid-cream", FOCUS_RING)}
    >
      {content}
    </Link>
  );
}

// The next step's mark: a yellow halo just outside the card's edge, pulsing
// where motion is allowed, and a "Next" ribbon on the top edge. The ribbon
// ends the card's accessible name ("Lesson, Start here, Next").
function NextMark() {
  return (
    <>
      <span
        aria-hidden="true"
        data-testid="next-halo"
        className="pointer-events-none absolute -inset-1.5 rounded-kid-xl border-4 border-kid-yellow motion-safe:animate-pulse"
      />
      <span className="sr-only">, </span>
      <span className="absolute -top-3.5 right-4 inline-flex items-center gap-1 rounded-badge border-2 border-kid-ink bg-kid-yellow px-2.5 py-0.5 text-sm font-semibold text-kid-ink">
        <ArrowRightIcon aria-hidden="true" className="size-4 shrink-0" />
        {NEXT_ACTIVITY_LABEL}
      </span>
    </>
  );
}
