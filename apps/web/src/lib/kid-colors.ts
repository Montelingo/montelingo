// The designers' Figma palette for the kid screens, as plain values. Tailwind
// exposes it as the `kid-*` colours (tailwind.config.ts), and the places that
// need a colour outside CSS (the web app manifest, the root layout's
// themeColor) read it from here, so each hex is written once.
//
// ink on cream, white, yellow, yellow-soft, land, fog, sea, sea-soft, pink and
// pink-soft, and muted on cream, white, fog, yellow-soft, sea-soft and
// pink-soft, are AA.
export const KID_COLORS = {
  ink: "#2B2D42",
  muted: "#4A5068",
  cream: "#FFF7E6",
  yellow: "#FFC93C",
  "yellow-soft": "#FFF1C7",
  coral: "#FF6B4A",
  land: "#C6EA82",
  fog: "#F3F6FB",
  line: "#D9DEE8",
  green: "#5DBB63",
  sea: "#5CC8E8",
  // The Ja tab's count tiles: words (sea) and stickers (pink).
  "sea-soft": "#DDF4FB",
  pink: "#FF8FB8",
  "pink-soft": "#FFE3EE",
  // The grown-ups area's "Odjavi se": only at 24px semibold, large text, where
  // it is AA on white.
  red: "#E5484D",
} as const;
