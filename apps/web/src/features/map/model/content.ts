import type { Schemas } from "@app/api-client";

import { type Locale, MONTENEGRIN } from "@/lib/locale";

// The map's content, the same for every account (ADR 0005), mapped from API
// responses that schemas.ts has checked. Generated types stop here: screens
// only see these. Ids are the content slugs (`coast`, `kotor`), except a
// word's, which is its UUID.

/**
 * The language of the words and the location names, Montenegrin in Latin
 * script, for the `lang` of the elements that show them, so a screen reader
 * speaks them in the right voice on an English screen too. Region names and
 * chapter titles are in the interface language (`contentName()`), unmarked.
 */
export const CONTENT_LANG = MONTENEGRIN;

export type Region = {
  id: string;
  name: string;
  locationCount: number;
};

export type Location = {
  id: string;
  name: string;
  regionId: string;
  chapterCount: number;
  wordCount: number;
};

/** A region with its locations, in content order. */
export type RegionDetail = {
  id: string;
  name: string;
  locations: readonly Location[];
};

export type Word = {
  id: string;
  /** Recording number (1–300), stable across environments, and the audio file name. */
  number: number;
  text: string;
  note: string | null;
  /** The 1024 px picture, for the lesson's big card; `null` without one. */
  imageUrl: string | null;
  /**
   * The 512 px picture, for the boards and word cards; `null` when `imageUrl`
   * is. `WordImage` offers both and the browser picks.
   */
  imageUrl512: string | null;
  /** Always `null` in phase 1 (ADR 0005). */
  audioUrl: string | null;
};

export type Chapter = {
  id: string;
  title: string;
  /** Recording order (1–30). */
  position: number;
  words: readonly Word[];
};

/**
 * A location with its chapters in recording order (by `position`), and each
 * chapter's words in recording order too (by `number`).
 */
export type LocationDetail = {
  id: string;
  name: string;
  regionId: string;
  chapters: readonly Chapter[];
};

/**
 * A region's name or a chapter's title in the interface language (ADR 0011,
 * #324): the API sends the Montenegrin and the English, and English screens
 * show the English, or the Montenegrin while it is empty. Only these two are
 * translated: location names and words are always the original.
 */
export function contentName(
  locale: Locale,
  montenegrin: string,
  english: string,
): string {
  return locale === "en" && english.trim() !== "" ? english : montenegrin;
}

export function toRegion(
  data: Schemas["RegionSummary"],
  locale: Locale,
): Region {
  return {
    id: data.id,
    name: contentName(locale, data.name, data.name_en),
    locationCount: data.location_count,
  };
}

function toLocation(data: Schemas["LocationSummary"]): Location {
  return {
    id: data.id,
    name: data.name,
    regionId: data.region_id,
    chapterCount: data.chapter_count,
    wordCount: data.word_count,
  };
}

export function toRegionDetail(
  data: Schemas["RegionDetail"],
  locale: Locale,
): RegionDetail {
  return {
    id: data.id,
    name: contentName(locale, data.name, data.name_en),
    locations: data.locations.map(toLocation),
  };
}

// The counting chapter, Brojimo in Berane (#374): its words are the numbers
// one to ten, recordings 281 (jedan) to 290 (deset). A picture of three things
// is hard to count at a glance, so these words show their numeral instead.
const FIRST_COUNTING_WORD = 281;
const LAST_COUNTING_WORD = 290;

/**
 * The numeral a word shows in place of its picture: "1" to "10" for the
 * counting words, keyed on the recording number (stable in every
 * environment); `null` for every other word, which shows its picture, and
 * for a word whose number is not known.
 */
export function wordNumeral(number: number | null): string | null {
  if (
    number === null ||
    number < FIRST_COUNTING_WORD ||
    number > LAST_COUNTING_WORD
  ) {
    return null;
  }
  return String(number - FIRST_COUNTING_WORD + 1);
}

export function toWord(data: Schemas["Word"]): Word {
  return {
    id: data.id,
    number: data.number,
    text: data.text,
    note: data.note,
    imageUrl: data.image_url,
    imageUrl512: data.image_url_512,
    audioUrl: data.audio_url,
  };
}

// The chapters and their words are put in the recording list's order (ADR
// 0005). The API already sends them that way; sorting here means no screen
// depends on it. Each sort is of a new array from map(), not of `data`.
function toChapter(data: Schemas["Chapter"], locale: Locale): Chapter {
  return {
    id: data.id,
    title: contentName(locale, data.title, data.title_en),
    position: data.position,
    words: data.words.map(toWord).sort((a, b) => a.number - b.number),
  };
}

export function toLocationDetail(
  data: Schemas["LocationDetail"],
  locale: Locale,
): LocationDetail {
  return {
    id: data.id,
    name: data.name,
    regionId: data.region_id,
    chapters: data.chapters
      .map((chapter) => toChapter(chapter, locale))
      .sort((a, b) => a.position - b.position),
  };
}
