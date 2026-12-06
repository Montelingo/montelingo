import type { Schemas } from "@app/api-client";

// The child's profile on the learning profile (#114, #117): first name, age
// band and animal buddy, each null until a grown-up sets it up. Learner copy
// is Montenegrin, like the rest of the learner area.

export type AgeBand = NonNullable<Schemas["Profile"]["age_band"]>;
export type Avatar = NonNullable<Schemas["Profile"]["avatar"]>;

export type Profile = {
  name: string | null;
  ageBand: AgeBand | null;
  avatar: Avatar | null;
  /** Whether every field is set, so the child can start exploring. */
  isComplete: boolean;
};

/**
 * The child before the profile is set up, where a buddy is drawn: the fox,
 * the welcome screens' own buddy. They have no name yet: screens show the
 * catalogs' `profile.explorer.placeholderName` ("Istraživač").
 */
export const PLACEHOLDER_EXPLORER: { name: null; avatar: Avatar } = {
  name: null,
  avatar: "fox",
};

/**
 * How the map shows the child: buddy, name and their band, which screens
 * show as the catalogs' `profile.explorer.bands` ("Istraživač · 5–6 godina").
 */
export type Explorer = {
  name: string;
  avatar: Avatar;
  ageBand: AgeBand;
};

// The bands as the cards show them, with an en dash. Keyed by band, so a band
// the API adds and this list lacks fails typecheck.
const AGE_BAND_LABELS: Record<AgeBand, string> = {
  "3-4": "3–4",
  "5-6": "5–6",
  "7": "7",
};

/**
 * The three bands, youngest first, as the setup step lists them. Their title
 * and what they mean are in the catalogs (`profile.age.bands`).
 */
export const AGE_BANDS: readonly { id: AgeBand; label: string }[] = (
  ["3-4", "5-6", "7"] as const
).map((id) => ({ id, label: AGE_BAND_LABELS[id] }));

/**
 * The six buddies, in the Figma order. Each one's name, for screen readers,
 * is in the catalogs (`profile.avatars`).
 */
export const AVATARS: readonly Avatar[] = [
  "fox",
  "bear",
  "bunny",
  "frog",
  "owl",
  "cat",
];

/** The buddy's picture in public/learner. */
export function avatarSrc(avatar: Avatar): string {
  return `/learner/avatar-${avatar}.svg`;
}

export function toProfile(profile: Schemas["Profile"]): Profile {
  return {
    name: profile.name,
    ageBand: profile.age_band,
    avatar: profile.avatar,
    isComplete: profile.is_complete,
  };
}

/** The child as the map shows them, or `null` until the profile is complete. */
export function toExplorer(profile: Profile): Explorer | null {
  const { name, ageBand, avatar, isComplete } = profile;
  if (!isComplete || name === null || ageBand === null || avatar === null) {
    return null;
  }
  return { name, avatar, ageBand };
}
