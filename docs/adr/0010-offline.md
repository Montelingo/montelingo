# ADR 0010: Offline Behaviour

- Status: Proposed (Accepted once the backend and frontend owners have reviewed it)
- Date: 2026-11-28

## Context

Epic #213 makes Montelingo work like an app on a family's tablet. #186 makes it installable. The rest of the epic (#215–#219) adds a service worker, so a child who has already opened a place can keep playing it without a connection, and the results reach the server later. Nothing past #186 starts before this ADR. The epic calls it ADR 0007, but that number went to more than one player, so it is 0010.

These facts from the code shape the decisions below:

- **Every learner screen is rendered on the server.** `/play/...` pages are React Server Components. `play/layout.tsx` checks the session, and loaders such as `loadGameScreen()` read the content and `GET /progress` on the server, then run the gates (only the server opens a place or a game, ADR 0005 and 0006). The HTML and the RSC payloads hold the child's name ("Bravo, Mia!") and the active player's state. Nothing can render a `/play` page without the server.
- **Content is the same for every account** (ADR 0005). State and the child's name are not.
- **Word images are already cache-safe.** Their URLs carry the file's hash and are served `immutable` for a year (#205). All 300 words, at both sizes, are 18 MB.
- **Results are recorded once** (ADR 0006), so sending one again changes no state. But a replay may add a heart, up to 5 a day on the server's clock in `Europe/Podgorica` (ADR 0009).
- **Result routes mean the session's active player** (ADR 0007). The session cookie is HttpOnly and lasts 30 days, with no sliding refresh (ADR 0004). A queued result can outlive the session, and the player, that made it.
- **The same-origin API proxy forwards only a fixed list of request headers** (`docs/frontend-architecture.md`, §API proxy). The query string is forwarded as is.
- **ADR 0008 says the web stores nothing else on the device** besides the session cookie. Offline play needs storage, so this ADR amends it.
- **The web app is on Next.js 16** with `output: "standalone"`. Turbopack is its default bundler for `next dev` and `next build`.

## Decisions

### What works offline

- **Only places this device has opened, and only their lesson and chapter games.** When a place's screen opens online, the app stores an **offline pack** for it (below) and caches its word images. Offline, the child can open that place, its lesson, and the `memory` and `match` games the server last said were open. A place never opened on this device does not work offline. Nothing is downloaded ahead of time.
- **Screens offline:**

| Screen                                   | Offline                                                                                          |
| ---------------------------------------- | ------------------------------------------------------------------------------------------------ |
| Map (`/play`, `/play/<region>`)          | A simple map with the packed places to open. Every other place shows that it needs the internet. |
| Place and chapter                        | Yes, for a packed place.                                                                         |
| Lesson                                   | Yes, for a packed place.                                                                         |
| `memory`, `match`                        | Yes, when the pack says the game is `available` or `completed`.                                  |
| Riječi (words and practice), Prizes, Ja  | No: the "you're offline" state (#218).                                                           |
| Switch player, grown-ups area, sign-out  | No. Each needs the server, and the grown-ups area is never cached.                               |
| Sign-in, sign-up, password reset, policy | No. Never cached.                                                                                |

- **Offline screens are one static page, `/play/offline`.** It is prerendered at build time, holds no personal data, and renders from the device's storage on the client. It uses the same client components as the online screens (`LessonCards`, `MemoryGame`, `MatchGame`, `WordCard`) and reads which screen to show from the URL the browser kept. A link inside it fails to fetch its page and falls back to a browser navigation, which the service worker answers with `/play/offline` again, at the new URL (#380). The service worker serves it whenever a navigation under `/play` fails for lack of a network. We rejected caching the server-rendered pages and their RSC payloads:
  - **They are personal.** Each one holds the child's name and the active player's state, so a shared tablet would keep one family's, or one child's, pages for the next.
  - **They freeze state.** A cached place page would show its locks from the moment it was cached, under whichever player was active then.
  - **Next.js's RSC requests are internal.** Their URLs and headers (`_rsc`, `Next-Router-State-Tree`) are not a public contract and change between versions, so a cache keyed on them would break silently on an upgrade.
- **The server still decides every lock.** Offline, the pack's state can only move a lesson to `done` or a game to `completed`, for things the server already opened. It never opens anything new. A lesson seen offline does not open its games until the server records it. We rejected letting the client open the games after an offline lesson: it would be a second copy of `calculate_chapter_state`, which ADR 0005 and 0006 rule out, and a child who has opened a place on this device has nearly always seen its lessons already.
- **Offline, nothing claims a reward.** The Bravo screen says the game or lesson is done, but shows no "+1 srce", no stars and no sticker, because only the server's answer knows them (ADR 0009). A place completed offline shows as completed after the queue sends it, and the next place opens then.
- **Offline, the child is not named.** The pack does not store the name, so `/play/offline` says "Bravo!" without one.

### Results made offline

- **They are queued in the browser, in IndexedDB, and sent when back online.** Not being able to play offline is what the epic sets out to fix. Each queued result is one record:

```text
QueuedResult = { v: 1, id: UUID, kind: "lesson" | "game", chapter: Slug, game: "memory" | "match" | null,
                 user_id: UUID, player_id: UUID, created_at: timestamp }
```

- **Only chapter results are queued.** Practice (`/practice/{game}/result`) is not offline (Riječi is out, above), so it is never queued.
- **A result made online but not saved is not queued.** The Bravo screen's "Ovo još nije sačuvano." with "Pokušaj ponovo" (#136) stays as it is. Only `/play/offline` writes to the queue.
- **The page sends the queue, not the service worker.** It sends through the browser API client and the same-origin proxy, so the Origin check (ADR 0004) and the session cookie work as for any mutation. It tries when `/play` or `/play/offline` loads, on the `online` event, and when the app comes back to the foreground. We do not use Background Sync: Safari, where most of these tablets are, does not support it.

### Sending order and answers

- **One at a time, oldest first, for one player at a time.** A child does a chapter's lesson before its games, so oldest first sends the lesson before the games that need it. Nothing is sent in parallel, so a lesson is always recorded before a game behind it in the queue reaches the server.
- **Each answer decides what happens to the result.** The queue matches on the error envelope's `code`, never the status alone: `409` means three different things here.

| Answer                                  | What the queue does                                                                                                                                                         |
| --------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `200`                                   | Removes it, and updates the pack's state from the answer's `ChapterResult`.                                                                                                 |
| `409 chapter_locked`, `409 game_locked` | Removes it. The server will not record it, and keeping it would retry forever. The pack takes the server's state on the next online load.                                   |
| `404 content_not_found`                 | Removes it. The content changed under it.                                                                                                                                   |
| `409 player_not_active` (new, below)    | Keeps it, and skips that player's results until the player is active again.                                                                                                 |
| `401`                                   | Keeps everything and stops. The grown-up signs in again (below).                                                                                                            |
| `422`                                   | Removes it and logs a warning without the ids. It means a client bug, and retrying cannot fix it.                                                                           |
| `403`, network error, `5xx`             | Keeps it and stops. It tries again on the next trigger, at most once a minute. A `403` here is the Origin check, which a deploy can break, so the results wait for the fix. |

- **Nothing about a removed result is shown to the child.** The server's state is what they see next. A dropped result can only be one the server would never have accepted.
- **A heart may be counted on another day, or twice.** The server counts hearts on its own clock when the result arrives, so ten replays made offline on Sunday give at most 5 hearts on the day they are sent. A result whose `200` was lost on the way back is sent again and may add a second heart. Both stay under the daily cap. We accept that rather than trust the tablet's clock for the cap, or add an idempotency key and its table for something worth "a little" (ADR 0009).

### Session, players and accounts

**Nothing of one account may reach another, and nothing of one player may reach another.**

- **The server checks the player.** The two chapter result routes take an optional query parameter, `player_id`. When it is present and is not the session's active player, the route answers `409 player_not_active` and records nothing. A session's active player always belongs to its account (ADR 0007), so the same check also stops a result reaching another account. The queue always sends it. It is a query parameter, not a header, because the proxy forwards the query string as is but drops headers outside its list. Without it, a route behaves as today.
- **The client checks the account first.** Before it sends anything, the queue reads `GET /auth/me` and sends only the results whose `user_id` matches. The server check above is what makes it safe. This check only saves requests that would fail.
- **The device's offline data has one owner.** IndexedDB stores the `user_id` of the account the packs and the queue belong to.
- **Session expired, or revoked by a password reset.** The queue gets `401`, keeps everything and stops. `/play` sends the grown-up to sign in, as today. When the same account signs in, the queue sends.
- **Another grown-up signs in on the same tablet.** After sign-in, if `/auth/me` names another account than the owner, the app deletes every pack, every queued result and the cached word images **before** it shows anything. The other account's unsent results are lost. We accept that: they could only be sent by signing in to that account, and keeping them would keep one family's data on a device another family now uses.
- **Sign-out.** Signing out needs the server, so the device is online. The app sends the queue first, then deletes every pack, every queued result and the cached word images, then signs out. A result that still cannot be sent is lost with them. If the queue holds results it could not send, the sign-out confirmation (#179) says how many are not saved yet before the grown-up confirms.
- **Account deleted.** After `POST /account/delete` answers `204` (ADR 0008), the app deletes the device's data as at sign-out, without sending the queue.
- **Switching player.** Switch player needs the server, so it works only online. The picker sends the queue before it switches, so the outgoing player's results go out first. A result left behind for another player waits: `409 player_not_active` keeps it until that player is active again.

### What the device stores

- **The offline pack, one per place opened,** in IndexedDB:

```text
OfflinePack = { location: LocationDetail, chapters: Chapter[], opened_at: timestamp,
                states: { [player_id]: ChapterState[] } }
```

- `location` and `chapters` are the place's content, the same for every account (ADR 0005), as the place's screen already loads it.
- `states` is each player's last known chapter states for this place, from `GET /progress`. It is the only personal data in the pack. There is no name, avatar, email, count, star or heart.
- **The queue**, in the same database (above).
- **Word images** in Cache Storage, cached as they are fetched. Their URLs carry the file's hash, so they never go stale.
- **The app shell** in Cache Storage (below). It holds no personal data.
- **Nothing else.** No API response goes into Cache Storage, and only the app writes to IndexedDB, through one module with a typed schema.

### What is never cached

The service worker never stores, and always sends to the network:

- Sign-in, sign-up, forgot password and reset password.
- The grown-ups area (`/play/me/grown-ups`), the players picker (`/play/me/players`), the account pages (`/account`) and the privacy policy (`/privatnost`).
- Every server-rendered page under `/play`. Offline, `/play/offline` stands in for them.
- **Every `/api/*` response.** That includes `/auth/me`, `/profile`, `/players`, `/progress`, `/account/export` and `/privacy-policy`. The pack is written by the app from data it already has, not cached by the service worker.
- Any response that sets a cookie, and any request that is not a same-origin `GET`.

It caches only: `/play/offline`, `/_next/static/*` (hashed, so cache-first), `/media/words/*` (hashed, cache-first), `/icons/*`, `/manifest.webmanifest` and the fonts the shell uses.

### Cache size

- **Every place opened stays, with no count limit.** The whole course is 17 places and 18 MB of images at both sizes, and a device usually needs only the size its screen uses. That fits easily in every browser's quota, and a limit would make a child lose a place they played last month for no gain.
- **Packs are dropped** at sign-out, at sign-in as another account, and when the account is deleted (above). On each online load, a pack whose place no longer exists in the content is dropped, and so is any cached image no pack refers to.
- **We ask for persistent storage.** `navigator.storage.persist()` is called once a pack is stored. Safari deletes a site's storage after 7 days without use unless it runs as a home screen app, so the offline promise holds only for the installed app there. The "you're offline" state (#218) covers the case where the browser dropped it anyway.

### Updates

- **A new deploy reaches an installed app on its next launch.** The browser checks `/sw.js` on every navigation. A new version installs in the background, caches its shell, and waits. It takes over when every window of the old version is closed, so the next launch runs it. There is no prompt and no reload during play. A child mid-game never sees the app change under them, and a "new version" prompt is a question for a grown-up that a child cannot answer.
- **One version, one shell cache.** The service worker carries the deploy's version, so every deploy changes `/sw.js` and the browser sees an update. Its shell cache is named after it. On activation it deletes the other versions' shell caches. The word image cache is not versioned: its URLs are content-addressed and stay valid across deploys.
- **The old shell stays usable until the new one is ready.** Cache-first on `/_next/static/*` keeps the old version's chunks while it runs, so a window open across a deploy keeps working instead of failing on chunks the new server no longer has.
- **A queue made by an old version is sent by the new one.** The queue's records carry `v`. A version that changes their shape must read every older `v` (an IndexedDB upgrade migrates them). The result routes change only by adding fields (ADR 0009 did so), so a result queued by an old version is still accepted.

### Tooling

- **A hand-written service worker,** about 150 lines of plain JavaScript with JSDoc types, checked by `tsc`, and tested with Vitest. It is served at `/sw.js` with `Cache-Control: no-cache`, and the build stamps the deploy's version into it. The Dockerfile already copies `public/` into the standalone image, and a route handler works there too, so either way of serving it fits `output: "standalone"`.
- **Why not Serwist.** Serwist is the maintained successor to `next-pwa`, and its strength is precaching a build manifest. We need very little of that: our shell is one page plus hashed files, cached at run time, and the rules above are a few routes each way.
  - `@serwist/next` is a webpack plugin, so it needs `next build --webpack` on Next.js 16, giving up Turbopack for every build.
  - `@serwist/turbopack` supports Turbopack but needs `esbuild-wasm` as a server external package, a route handler and a provider in the root layout. It is newer than Next.js 16 support in the rest of the ecosystem, and its development mode is reported to be incomplete.
  - Both put a third-party layer between us and the rules above, which are the part that must be right (what is never cached, and whose data it is).
- **We revisit this** if we come to need a precache manifest (for example, audio for every place ahead of time) or the hand-written worker grows past a few hundred lines.

## API contract

Two existing routes gain one optional query parameter. Nothing else changes, and every existing caller keeps working without it.

| Method | Path                                                              | operation_id               | Success             | Errors                            |
| ------ | ----------------------------------------------------------------- | -------------------------- | ------------------- | --------------------------------- |
| POST   | `/api/v1/chapters/{chapter_id}/lesson?player_id=`                 | `progress_complete_lesson` | `200 ChapterResult` | adds `409 player_not_active`, 422 |
| POST   | `/api/v1/chapters/{chapter_id}/games/{game_id}/result?player_id=` | `progress_complete_game`   | `200 ChapterResult` | adds `409 player_not_active`, 422 |

- `player_id` is a UUID. A malformed one is a `422`.
- `409 player_not_active` uses the standard error envelope. It is checked after the session and before the chapter, so it never says whether a chapter exists or is locked for a player who is not active.

## Deferred

Offline practice from the Riječi tab, and its queue. Downloading places ahead of time. Audio, which will be cached by place with the images (#187). An "Install" button and push notifications (out of scope in #213). Each gets its own ticket when it is built.

## Consequences

- #215 builds the service worker: the shell cache, the never-cached rules, `/play/offline` as the navigation fallback and the update flow above. `manifest.ts`'s comment ("No service worker: the app needs the network") changes with it.
- #216 writes the offline pack when a place's screen opens, caches its images, asks for persistent storage, and builds `/play/offline` from the existing client components.
- #217 builds the queue, the order and the answers above, and the deletion at sign-out, sign-in as another account, account deletion and player switch. The `player_id` parameter is a backend change: if #217 would grow past the epic's 300 lines, it goes in its own backend ticket, which #217 needs.
- #218 shows the "you're offline" state for every screen in the table above that does not work offline.
- #219 proves, end to end: install, open a place, go offline, play its lesson and a game, come back online, and see both recorded, in that order. It also proves that a second account signing in on the same browser finds no pack and no queue, and that a queued result never reaches another player.
- ADR 0006 is amended: the two chapter result routes take `player_id`.
- ADR 0008 is amended: the device stores the offline packs, the queue and cached word images. They stay on the family's device. They are deleted at sign-out, at account deletion from this device, and when another account signs in. An expired session, and an account deleted from another device, leave them until the next sign-in on this device. Product adds a line about it to the privacy policy, and decides whether that is a material change (ADR 0008, Policy version).
- A child who plays offline for a long time and whose grown-up signs in as someone else loses those results. A child who does a new lesson offline waits for the internet to play its games. We accept both to keep one account's data off another's screen and the server the only judge of a lock.
