# ADR 0006: Lessons and Games

- Status: Accepted
- Date: 2026-11-15
- Amended: 2026-11-21 (#139: completing a place and what opens next)
- Amended: 2026-11-27 (#270, ADR 0009: a replay may add a heart; stars are no longer deferred)
- Amended: 2026-11-28 (#294: Sastavi riječi, a practice-only game)
- Amended: 2026-11-28 (#214, ADR 0010: the result routes take an optional `player_id`)
- Amended: 2026-11-29 (#350: each picture is followed by its word, a second a card, no Slike / Riječi switch)

## Context

Phase 1 (ADR 0005, epic #70) shows the map, each place's word groups and which places an account may open. Phase 2 (epic #120) turns a place into something a child does: first a lesson that shows the words, then games that practise them. Backend and frontend tickets build on the same data model and API at the same time, so both are frozen here, as #58 did for phase 1.

Word images exist for Budva (#127). Audio does not exist yet, so nothing in this phase may depend on sound.

## Decisions

- **The chapter is the unit.** A chapter (one word group of 10 words) has one lesson and its games. A place with two chapters has two lessons, and each chapter's games are practised and unlocked separately.
- **The lesson follows the Doman method.** Amended by #350. It shows the chapter's ten words one card at a time, each picture followed by its word: picture 1, word 1, picture 2, word 2, and so on. Each card holds one thing, the picture alone with nothing written on it, or the word alone in large letters. A picture and its word are never on one card, so the child sees the word as written text, not as a caption to guess from the picture. There is no switch between pictures and words: one pass shows both. Once a grown-up taps **Počni**, the lesson plays itself, as Doman's flash cards do: each card stays one second, then the next, to the end. One button pauses it (**Pauza**) and goes on (**Nastavi**), so the grown-up can stop on a word, and moving content can be stopped (WCAG 2.2.2); the lesson also pauses when the page is hidden. There is no sound: the grown-up reads the words aloud until audio arrives. The lesson counts as seen when it reaches the last card, the last word. It can be watched again at any time.
- **Two games, the same for every chapter.** `memory`: cards face down, find the pairs of the same picture. `match`: one picture and three written words, tap the word that goes with it. Game ids are a fixed set in code, not content. Neither game has a timer, a score or a fail state: a wrong pick is simply tried again.
- **A game may be practice only.** Amended by #294. `spell` (**Sastavi riječi**) is played only from the Riječi tab (#237), with the words the child has learned, and no chapter has it. It changes no lesson, game state, lock, place or sticker, so a place is still completed by `memory` and `match` alone, and "two games, the same for every chapter" still holds. Most children of this age cannot spell yet: a game every chapter needed would hold back the ones who read whole words, which is what the Doman lesson teaches. As practice, it is there for the ones who are ready.
- **Sastavi riječi shows a picture and builds its word.** One round is a word's picture, one empty slot per letter, and one tile per letter of that word, shuffled. The child taps the tiles in order. Letters are Montenegrin letters, not characters: `lj`, `nj` and `dž` are one tile each, so "konj" has three. Only the word's own letters are offered, with no extra ones: the task is the order, not finding letters among distractors. A wrong tile bounces back and stays tappable, so there is no fail state, as in the other games. A game is `SPELL_ROUNDS = 5` words from the learned ones with a picture of their own, no space and at most 8 letters, chosen at random and played shortest first. The five are steps of one game, not levels saved between visits: nothing is stored until the game is finished, and nothing locks.
- **The lesson unlocks the games, and the server decides.** As ADR 0005 does for places, one pure domain function, `calculate_chapter_state`, computes a chapter's state, and the frontend never computes a lock. A chapter's `lesson` is `todo` or `done`. Each game is `locked` until the lesson is `done`, then `available`, then `completed` once it has been played to the end. Both games open together.
- **Results are recorded once.** Finishing the lesson or a game is recorded the first time only. Repeating it is allowed and answers `200`, but changes no state. There is no score to keep. Amended by ADR 0009: a replay may add a heart, up to a daily cap, and changes nothing else.
- **Doing anything in a place starts it.** The first lesson or game recorded in a place also creates its `location_progress` row (`started_at`), so the map shows the place as `in-progress`.
- **Finishing every chapter completes a place, and that opens the next place.** Amended by #139. A place is completed when every one of its chapters has its lesson seen and every game completed. Because the games need the lesson, the last thing done in a place is always a game: recording it sets `location_progress.completed_at` in the same transaction, once. `calculate_map_states` then makes the next place in content order `available`: the next place in the region, and after a region's last place, the first place of the next region, and that region opens with it. Only that one place opens. A place with no chapters is never completed. Replaying a game in a completed place changes nothing, and a completed place stays open. Replaying a game in a place whose games are all done but that is not marked completed (one finished before #139, or after content changed) marks it then.
- **Two new tables, in one migration.** `chapter_progress` has one row per started chapter, keyed by (learning profile, chapter), with `lesson_completed_at`. `game_results` has one row per finished game, unique on (learning profile, chapter, game), with a check constraint on the game id and `completed_at`. Both cascade on delete, like `location_progress`. One migration creates both, on top of #117's, so parallel tickets never create competing Alembic heads.
- **Word images are static files.** ADR 0005 expected media tables and storage. For now, images are WebP files in the web app at `apps/web/public/media/words/{number:04}.webp`, named by recording number like the future audio files. `WORD_IMAGES` in the content module lists the words that have one, and the API returns `/media/words/NNNN.webp` for those and `null` for the rest (#127). A test keeps the list and the files in step (#128). Moving to object storage later changes only the URL, not the contract. `audio_url` stays `null`.

## API contract

Path parameters are slugs. Every route requires a session and only reads or writes the current account's learning profile.

| Method | Path                                                   | operation_id               | Success                                  | Errors        |
| ------ | ------------------------------------------------------ | -------------------------- | ---------------------------------------- | ------------- |
| GET    | `/api/v1/progress`                                     | `progress_get`             | `200 ProgressState`, now with `chapters` | 401           |
| POST   | `/api/v1/chapters/{chapter_id}/lesson`                 | `progress_complete_lesson` | `200 ChapterState`                       | 401, 404, 409 |
| POST   | `/api/v1/chapters/{chapter_id}/games/{game_id}/result` | `progress_complete_game`   | `200 ChapterState`                       | 401, 404, 409 |

```text
ChapterState  = { id: Slug, lesson: "todo" | "done", games: GameState[] }
GameState     = { id: "memory" | "match", state: "locked" | "available" | "completed" }
ProgressState = { regions: RegionState[], locations: LocationState[], chapters: ChapterState[] }
```

- `games` is always listed in the same order: `memory`, then `match`.
- `ProgressState.chapters` lists only the chapters of places that are not `locked`. For a new account, that is Budva's two chapters.
- Errors use the standard error envelope:
  - `404 content_not_found` for an unknown chapter or game.
  - `409 chapter_locked` when the chapter's place is `locked`.
  - `409 game_locked` when the game is still `locked` because the lesson is not `done`.
- Amended by ADR 0010: both `POST` routes take an optional `player_id` query parameter. When it is not the session's active player, they answer `409 player_not_active` and record nothing, so a result queued offline never reaches another player or account.

## Deferred

Feathers and rewards. Audio and the word card's sound button. A "learned" mark per word. Scores and difficulty (stars and hearts: ADR 0009). Choosing content or games by age band. More chapter game types. Each gets its own ticket or ADR when it is built.

## Consequences

Backend tickets (#122–#126) and frontend tickets (#129–#137) build against this contract in parallel. The frontend builds the lesson and games against fixtures and wires them to the API last (#136). Because the server owns every lock, a child cannot reach a game by URL before seeing the lesson. Adding a chapter game later means a new game id in code, the check constraint and the domain function. Adding a practice-only game means a new practice game id and the `heart_events` check constraint only (#294), and changes no chapter, star or place. Adding images means adding files and their numbers to `WORD_IMAGES`, with no migration.
