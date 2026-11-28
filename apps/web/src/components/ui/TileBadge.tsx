import {
  CheckCircleIcon,
  ClockIcon,
  LockClosedIcon,
  PlayIcon,
} from "@heroicons/react/24/solid";

import { cn } from "@/lib/cn";

// A card's state, drawn as a badge: an icon and a label in the kid palette, so
// a state never rests on colour alone. The chapter cards and the lesson and
// game cards use it. Not a client module, so Server Components can use it.

/** The states a card's badge can show. */
export type TileState = "locked" | "available" | "in-progress" | "completed";

export type TileStateStyle = {
  Icon: typeof LockClosedIcon;
  /** The badge's edge, background and text colour. */
  badge: string;
};

// Full class names, so Tailwind's content scan finds every one. Each pair is
// AA in kid-colors.ts: muted on fog, ink on yellow-soft, sea-soft and land.
// A locked badge's edge is muted, like the flat card it sits on.
export const TILE_STATE_STYLES: Record<TileState, TileStateStyle> = {
  locked: {
    Icon: LockClosedIcon,
    badge: "border-kid-muted bg-kid-fog text-kid-muted",
  },
  available: {
    Icon: PlayIcon,
    badge: "border-kid-ink bg-kid-yellow-soft text-kid-ink",
  },
  "in-progress": {
    Icon: ClockIcon,
    badge: "border-kid-ink bg-kid-sea-soft text-kid-ink",
  },
  completed: {
    Icon: CheckCircleIcon,
    badge: "border-kid-ink bg-kid-land text-kid-ink",
  },
};

type TileBadgeProps = {
  state: TileState;
  /** The state's words, such as "Start here". */
  label: string;
  /** Replaces the state's icon, for copy that fits the feature. */
  Icon?: TileStateStyle["Icon"];
};

/** The state badge: the state's icon and `label`, in the state's colours. */
export function TileBadge({ state, label, Icon }: TileBadgeProps) {
  const style = TILE_STATE_STYLES[state];
  const BadgeIcon = Icon ?? style.Icon;
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-badge border-2 px-2.5 py-1 text-sm font-semibold",
        style.badge,
      )}
    >
      <BadgeIcon aria-hidden="true" className="size-5 shrink-0" />
      {label}
    </span>
  );
}
