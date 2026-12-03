import { ApiClientError } from "@app/api-client";

import type { LocationDetail, Word } from "@/features/map";

import type { QueuedResult } from "./queued-result";

export const ACCOUNT = "11111111-1111-4111-8111-111111111111";
export const OTHER_ACCOUNT = "22222222-2222-4222-8222-222222222222";
export const MIA = "33333333-3333-4333-8333-333333333333";
export const LUKA = "44444444-4444-4444-8444-444444444444";

let made = 0;

/** A queued lesson, or a game with `game`, for Mia on ACCOUNT by default. */
export function queued(
  chapter: string,
  game: "memory" | "match" | null = null,
  overrides: Partial<Pick<QueuedResult, "user_id" | "player_id">> = {},
): QueuedResult {
  made += 1;
  const common = {
    v: 1 as const,
    id: `00000000-0000-4000-8000-${String(made).padStart(12, "0")}`,
    chapter,
    user_id: ACCOUNT,
    player_id: MIA,
    created_at: made,
    ...overrides,
  };
  return game === null
    ? { ...common, kind: "lesson", game: null }
    : { ...common, kind: "game", game };
}

/** The API's error answer, as the client throws it. */
export function apiError(status: number, code: string): ApiClientError {
  return new ApiClientError(status, {
    error: { code, message: "API message", request_id: "req-1", details: null },
  });
}

/** Word `number`, with both picture files unless `withImage` is false. */
export function word(number: number, withImage = true): Word {
  const file = String(number).padStart(4, "0");
  return {
    id: `word-${number}`,
    number,
    text: `riječ ${number}`,
    note: null,
    imageUrl: withImage ? `/media/words/${file}.webp?v=aa${number}` : null,
    imageUrl512: withImage
      ? `/media/words/${file}-512.webp?v=bb${number}`
      : null,
    audioUrl: null,
  };
}

/** A place in `coast` with a chapter per list of words. */
export function place(id: string, ...chapters: Word[][]): LocationDetail {
  return {
    id,
    name: id,
    regionId: "coast",
    chapters: chapters.map((words, index) => ({
      id: `${id}-${index + 1}`,
      title: `Poglavlje ${index + 1}`,
      position: index + 1,
      words,
    })),
  };
}
