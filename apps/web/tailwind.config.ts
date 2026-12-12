import type { Config } from "tailwindcss";
import colors from "tailwindcss/colors";

import { KID_COLORS } from "./src/lib/kid-colors";

// Design tokens (docs/frontend-architecture.md §8). Components use these names,
// never one-off values, and pick state classes from static lookup maps so the
// content scan sees every full class name.
//
// Text pairs are WCAG AA (4.5:1) or better:
// - ink on surface or surface-muted, ink-muted on surface
// - ink, ink-muted, focus and action on kid-cream, the page background (#341)
// - action-ink on action (and on action-hover)
// - each art palette's ink on its bg (the art is decorative, but the initial
//   should still read)

// Touch targets: 48 CSS px is the minimum for a control; the learner area's
// own controls use the larger size, for small fingers.
const touchSizes = {
  touch: "3rem",
  "touch-lg": "3.5rem",
};

// The learner area's side gutter, widened to the safe area on devices with a
// notch or rounded corners (non-zero only with `viewport-fit=cover`).
const GUTTER = "1.5rem";
const BAR_GAP = "0.75rem";

const config: Config = {
  content: ["./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        ink: { DEFAULT: colors.slate[900], muted: colors.slate[700] },
        // sunken: skeleton blocks standing in for content while it loads.
        surface: {
          DEFAULT: colors.white,
          muted: colors.slate[100],
          sunken: colors.slate[200],
        },
        focus: colors.indigo[600],
        // Primary buttons and button-like links: action-ink on action.
        action: {
          DEFAULT: colors.indigo[700],
          hover: colors.indigo[800],
          ink: colors.white,
        },
        // The map's chrome (top bar, side panel, bottom nav) and the other
        // kid screens: the designers' Figma palette, kept in kid-colors.ts so
        // the manifest and the root layout share it.
        kid: KID_COLORS,
        // PlaceholderArt palettes: background, pattern, and initial.
        art: {
          1: {
            bg: colors.rose[100],
            pattern: colors.rose[300],
            ink: colors.rose[900],
          },
          2: {
            bg: colors.amber[100],
            pattern: colors.amber[300],
            ink: colors.amber[900],
          },
          3: {
            bg: colors.lime[100],
            pattern: colors.lime[300],
            ink: colors.lime[900],
          },
          4: {
            bg: colors.emerald[100],
            pattern: colors.emerald[300],
            ink: colors.emerald[900],
          },
          5: {
            bg: colors.cyan[100],
            pattern: colors.cyan[300],
            ink: colors.cyan[900],
          },
          6: {
            bg: colors.blue[100],
            pattern: colors.blue[300],
            ink: colors.blue[900],
          },
          7: {
            bg: colors.violet[100],
            pattern: colors.violet[300],
            ink: colors.violet[900],
          },
          8: {
            bg: colors.fuchsia[100],
            pattern: colors.fuchsia[300],
            ink: colors.fuchsia[900],
          },
        },
      },
      spacing: {
        ...touchSizes,
        gutter: GUTTER,
        // The map chrome's big play button.
        "touch-xl": "4.5rem",
      },
      width: {
        // The bottom nav, floating from 1024px wide.
        "bottom-nav": "32.5rem",
        // The map screen's side panel, from 1024px wide.
        "side-panel": "22.5rem",
      },
      // Tailwind 3.4 derives these from `spacing` too; listed so the touch
      // sizes do not depend on that.
      size: touchSizes,
      minHeight: touchSizes,
      minWidth: touchSizes,
      // Padding that keeps content inside the safe area: the gutter, or the
      // inset when it is larger. env() falls back to 0px where unsupported.
      padding: {
        "safe-t": `max(${BAR_GAP}, env(safe-area-inset-top, 0px))`,
        "safe-r": `max(${GUTTER}, env(safe-area-inset-right, 0px))`,
        "safe-b": `max(${GUTTER}, env(safe-area-inset-bottom, 0px))`,
        "safe-l": `max(${GUTTER}, env(safe-area-inset-left, 0px))`,
      },
      maxWidth: {
        learner: "72rem",
        // The centred column of the bottom nav's tabs (Prizes, Words, Me).
        // Wide enough for a region of 11 stickers on one line on the Prizes
        // screen: 11 × 96 (w-24) + 10 × 8 (gap-x-2) = 1136px, plus the card's
        // 2 × 20 padding and 2 × 3 border = 1182px, plus the 2 × 24 gutter =
        // 1230px ≤ 1248px. On a narrower screen the row wraps (a tablet on
        // its side, 1133px, fits 10).
        tab: "78rem",
      },
      borderRadius: {
        tile: "1.25rem",
        badge: "9999px",
        // The map chrome's rounded cards and chips.
        "kid-sm": "1.125rem",
        kid: "1.25rem",
        "kid-md": "1.375rem",
        "kid-lg": "1.75rem",
        "kid-xl": "2rem",
      },
      borderWidth: {
        3: "3px",
      },
      // The map chrome's "raised" look: a hard ink shadow straight below.
      boxShadow: {
        "raised-4": "0 4px 0 0 #2B2D42",
        "raised-6": "0 6px 0 0 #2B2D42",
        // A word card's softer raised edge, in kid-line grey.
        "raised-line-4": "0 4px 0 0 #D9DEE8",
      },
      aspectRatio: {
        tile: "4 / 3",
      },
      gridTemplateColumns: {
        // As many columns of at least 13rem as fit, never wider than the
        // container. auto-fill (not auto-fit) keeps empty tracks, so three
        // cards on a wide screen stay tile-sized instead of stretching.
        //
        // Smallest supported tablet, iPad mini 6 (744 × 1133 CSS px), minus
        // the 1.5rem gutter on each side, with the 1rem (gap-4) gap:
        // - portrait: 744 − 48 = 696 px; 3 columns need 3·208 + 2·16 = 656 ✓
        //   (4 would need 880)
        // - landscape: 1133 − 48 = 1085 px; 4 columns need 4·208 + 3·16 = 880 ✓
        //   (5 would need 1104)
        // Tailwind's md breakpoint (768px) is wider than the portrait tablet,
        // so the grid relies on this rule, not on breakpoints.
        tiles: "repeat(auto-fill, minmax(min(100%, 13rem), 1fr))",
        // The same rule with columns of at least 10rem, for a place's word
        // cards, which carry one word instead of a title and a badge, so a
        // group of 10 takes three rows in portrait and two in landscape. With
        // the same gutters and gap:
        // - portrait: 696 px; 4 columns need 4·160 + 3·16 = 688 ✓
        //   (5 would need 864)
        // - landscape: 1085 px; 6 columns need 6·160 + 5·16 = 1040 ✓
        //   (7 would need 1216, more than max-w-learner's 1152 too)
        words: "repeat(auto-fill, minmax(min(100%, 10rem), 1fr))",
        // A line of at most 10, each at least `--row-min` wide, as many as
        // fit below that: a region's stickers on the Prizes tab (6rem,
        // gap-x-2). The max() makes a column at least a tenth of the row less
        // its 9 gaps, so an 11th never fits; on a narrower row the minimum
        // wins and fewer fit. auto-fit drops the empty columns, so a line of
        // fewer than 10 spreads across the whole row. The row sets
        // `--row-min` and `--row-gap`.
        "row-of-10":
          "repeat(auto-fit, minmax(max(var(--row-min), (100% - 9 * var(--row-gap)) / 10), 1fr))",
        // The map screen (MapScreen): the map's frame, and the side panel from
        // 1024px wide.
        "map-screen": "minmax(0, 1fr) auto",
      },
      gridTemplateRows: {
        // The map screen: the top bar, the map's frame (which may shrink to
        // nothing rather than push the bottom nav off the screen), and the
        // bottom nav.
        "map-screen": "auto minmax(0, 1fr) auto",
      },
      screens: {
        // A screen too short for the map's extras (a phone on its side): the
        // level card leaves out its picture and the map leaves out the next
        // stop card, so the map and the card still fit without scrolling.
        short: { raw: "(max-height: 32rem)" },
        // A screen not tall enough for the map's side panel at full size (a
        // 720px laptop, a tablet on its side, 744px): the panel tightens its
        // gaps and padding so it fits without scrolling.
        compact: { raw: "(max-height: 48rem)" },
      },
      keyframes: {
        // NavigationProgress's bar: a third of the screen's width, sliding
        // across it again and again until the next page arrives.
        "navigation-progress": {
          "0%": { transform: "translateX(-100%)" },
          "100%": { transform: "translateX(300%)" },
        },
        // A locked card's answer to a tap: a small shake.
        wiggle: {
          "0%, 100%": { transform: "rotate(0deg)" },
          "20%": { transform: "rotate(-3deg)" },
          "40%": { transform: "rotate(3deg)" },
          "60%": { transform: "rotate(-2deg)" },
          "80%": { transform: "rotate(2deg)" },
        },
        // A found pair in Memory (#340): a short pop, up and back, after the
        // second card's 300 ms turn, so both cards are seen to pop.
        pop: {
          "0%, 100%": { transform: "scale(1)" },
          "50%": { transform: "scale(1.08)" },
        },
        // The card to go to instead, after a tap on a locked one: a bounce.
        nudge: {
          "0%, 100%": { transform: "scale(1)" },
          "30%": { transform: "scale(1.06)" },
          "60%": { transform: "scale(0.98)" },
        },
        // Earl waiting at the next place on the map (#359): a slow, small
        // bob, in his art's units.
        "earl-bob": {
          "0%, 100%": { transform: "translateY(0)" },
          "50%": { transform: "translateY(-4px)" },
        },
        // Earl landing at the next place (#360): a small dip and back.
        "earl-settle": {
          "0%, 100%": { transform: "translateY(0)" },
          "40%": { transform: "translateY(5px)" },
          "70%": { transform: "translateY(-2px)" },
        },
        // Earl's greeting when he lands (Earl.tsx), one timeline in three
        // parts, in his art's units. --earl-side is 1 when the place is on
        // his right, -1 on his left; --earl-look-x/y the way to it. After
        // the dip he glances there (24-48%), looks back at the child with a
        // blink (48-62%), opens that wing, "Come see!" (62-86%), and rests.
        "earl-arrive-head": {
          "0%, 24%, 56%, 100%": { transform: "translateX(0) rotate(0deg)" },
          "36%, 48%": {
            transform:
              "translateX(calc(var(--earl-look-x) * 2px)) rotate(calc(var(--earl-side) * 10deg))",
          },
          "66%, 84%": {
            transform: "translateX(0) rotate(calc(var(--earl-side) * -7deg))",
          },
        },
        "earl-arrive-eyes": {
          "0%, 24%, 56%, 62%, 100%": {
            transform: "translate(0, 0) scaleY(1)",
          },
          "36%, 48%": {
            transform:
              "translate(calc(var(--earl-look-x) * 4.5px), calc(var(--earl-look-y) * 3px)) scaleY(1)",
          },
          "59%": { transform: "translate(0, 0) scaleY(0.1)" },
        },
        "earl-arrive-wing": {
          "0%, 58%, 100%": { transform: "rotate(0deg)" },
          "68%, 80%": { transform: "rotate(calc(var(--earl-side) * -80deg))" },
          "74%": { transform: "rotate(calc(var(--earl-side) * -60deg))" },
          "86%": { transform: "rotate(calc(var(--earl-side) * -20deg))" },
        },
        // The same answers without movement, for prefers-reduced-motion.
        "locked-flash": {
          "0%, 100%": { boxShadow: `0 0 0 0 ${colors.slate[500]}` },
          "50%": { boxShadow: `0 0 0 6px ${colors.slate[500]}` },
        },
      },
      animation: {
        "navigation-progress": "navigation-progress 1s ease-in-out infinite",
        // A tap that does nothing: a locked or wrong answer, a shaken gate.
        wiggle: "wiggle 400ms ease-in-out",
        "locked-flash": "locked-flash 400ms ease-in-out",
        nudge: "nudge 600ms ease-in-out",
        pop: "pop 300ms ease-out 300ms",
        "earl-bob": "earl-bob 2.4s ease-in-out infinite",
        // His greeting: once, from touchdown, about 1.45 s.
        "earl-arrive-head": "earl-arrive-head 1450ms ease-in-out",
        "earl-arrive-eyes": "earl-arrive-eyes 1450ms ease-in-out",
        "earl-arrive-wing": "earl-arrive-wing 1450ms ease-in-out",
        // Earl landing: he settles, then bobs while he waits.
        "earl-land":
          "earl-settle 400ms ease-out, earl-bob 2.4s ease-in-out 400ms infinite",
      },
    },
  },
  plugins: [],
};

export default config;
