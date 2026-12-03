// What the map says when a child taps a locked place or region (#373): the
// road there is not open yet, and which place to finish first. Calm, never
// blaming. The copy is two constants with a `{place}` placeholder, so the
// catalogs (#320) can take them over as they are.

/** A locked place's or region's answer to a tap. */
export const LOCKED_ROAD_MESSAGE = "Put za {place} još nije otvoren.";

/** The hint after it: the next place to finish. */
export const FINISH_FIRST_HINT = "Prvo završi {place}.";

/** A place or region, as the map knows it. */
type Named = { id: string; name: string };

// Both sentences put the name after "za" or "završi", in the accusative.
// Names come from the API in the nominative; these are the ones whose
// accusative differs, by content id (content.json). Any other name, such as
// Kotor, Pljevlja or "Sjever i planine", is the same in both. This is
// Montenegrin grammar, not the name: when the catalogs come (#320), it
// belongs in me.json's messages (an ICU `select` on the id), so English
// keeps the name as the API gives it.
const ACCUSATIVE: Readonly<Record<string, string>> = {
  budva: "Budvu",
  podgorica: "Podgoricu",
  coast: "Obalu",
  central: "Centralnu Crnu Goru",
};

function accusative({ id, name }: Named): string {
  return Object.hasOwn(ACCUSATIVE, id) ? (ACCUSATIVE[id] ?? name) : name;
}

function fill(template: string, place: Named): string {
  return template.replaceAll("{place}", accusative(place));
}

/**
 * "Put za Kotor još nije otvoren. Prvo završi Budvu.": why `locked` does not
 * open, with the hint when there is a `next` place to finish first.
 */
export function lockedMessage(locked: Named, next: Named | null): string {
  const message = fill(LOCKED_ROAD_MESSAGE, locked);
  return next === null
    ? message
    : `${message} ${fill(FINISH_FIRST_HINT, next)}`;
}
