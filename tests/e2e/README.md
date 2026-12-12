# End-to-end tests

[`smoke.sh`](smoke.sh) smoke-tests the full Docker Compose stack (`postgres`, `api`, `web`). It waits for the API liveness endpoint and the web homepage to respond, then asserts that API liveness, API readiness (database connectivity), and the web homepage each return `200`. It also checks the web's same-origin `/api/*` proxy: API liveness through the web origin returns `200`, and an unknown API route returns the API's `404`. The homepage and the proxied API liveness response both carry the security headers from `next.config.ts` (`Content-Security-Policy: frame-ancestors 'none'`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`). Finally it checks authentication routing: the sign-in page returns `200`, and the protected `/account` page and learner area (`/play?x=1`), requested without a session cookie, redirect (`307`) to `/sign-in?next=…` with their path and query string. With a session cookie the API does not recognize, both get past the proxy and redirect to sign-in themselves (`/account` from its page, `/play` from its layout, which learns the requested path and query from the proxy); they stream, so those checks look for the redirect's `<meta http-equiv="refresh">` in a `200` response. They run once `GET /api/v1/auth/me` answers `401` for an unknown session, and are reported as skipped while that endpoint is still a stub. The stale-session checks send the cookie named by `MONTELINGO_SESSION_COOKIE_NAME` (default `montelingo_session`), so export it when the stack uses a custom name. It also checks the password-reset pages: `/forgot-password` returns `200`, and `/reset-password?token=…` returns `200` with a `Referrer-Policy: no-referrer` header and a `<meta name="referrer" content="no-referrer">` tag, so the token in its URL never leaves in a `Referer` header.

```bash
docker compose up --build -d
pnpm e2e:smoke
docker compose down -v
```

Optional environment variables: `API_URL` (default `http://localhost:8000`), `WEB_URL` (default `http://localhost:3000`), `MAX_ATTEMPTS` (default `30`), `SLEEP_SECONDS` (default `2`).

The `e2e.yml` workflow runs the same steps on every pull request and push to `main`.

[`auth.sh`](auth.sh) proves the real web-origin authentication flow through the proxy,
API, Postgres, and Mailpit. It creates a unique account, checks sign-up/sign-in,
`/api/v1/auth/me`, protected account routing, a new account's map (the signed-in
sign-in page leads to `/play`; `/play` lists the three regions in order with only
the coast open; `/play/coast` shows its six places with Budva open as the next
stop; the locked `/play/central` redirects to `/play?notice=region-locked`, which
explains why; and the unknown `/play/atlantis` shows the learner not-found page,
all checked in the page HTML because these pages stream; the map checks are
reported as skipped while the content read endpoints still answer `501`, unless
`E2E_REQUIRE_MAP=1`, which makes a non-`200` from `GET /api/v1/regions` fail the
run instead; set it once the content seed (#62) and read endpoints (#63) land),
sign-out, password reset using the link retrieved from Mailpit's HTTP API,
password replacement, sign-in rate limiting, and foreign-origin protection. It ends
with children's data (#248, ADR 0008), on the same account: a sign-up without
parental consent is refused (`422`, naming `parental_consent`); the data export
is a JSON attachment that is never cached, holds the account with its stored
consent and policy version and its player, and has no password hash or token,
and answers `401` without a session; deleting the account with a wrong password
answers `403` and keeps it, the right one answers `204`, after which the old
cookie and the password both get `401`, and Mailpit has "Tvoj Montelingo nalog
je obrisan". It uses `jq` to parse JSON, in addition to Bash and curl.

```bash
docker compose up --build -d --wait
pnpm e2e:smoke
pnpm e2e:auth
docker compose down -v
```

Optional variables for `auth.sh`: `WEB_URL` (default `http://localhost:3000`),
`MAILPIT_URL` (default `http://localhost:8025`), `MAX_ATTEMPTS` (default `30`),
`SLEEP_SECONDS` (default `2`), and `E2E_REQUIRE_MAP` (default `0`; `1` fails
instead of skipping the map checks).

## Browser tests (Playwright)

[`playwright.config.ts`](playwright.config.ts) runs the specs in
[`browser/`](browser/) in Chromium against an already running stack, in two
projects sized to the smallest supported learner tablet (iPad mini 6, 744 × 1133
CSS px, touch): `tablet-portrait` and `tablet-landscape`. Every spec runs in
both. [`sign-in.spec.ts`](browser/sign-in.spec.ts) proves the setup: the sign-in
page loads with its heading and button.

[`budva-journey.spec.ts`](browser/budva-journey.spec.ts) is the phase 1 happy
path. It signs up a new account through the form, signs out, signs in, lands on
`/play`, opens Obala, opens Budva, opens the "Na plaži" chapter from its card, and
checks that it lists its 10 words in recording order, and that Back from the
lesson returns to the chapter. Then, on the same account (#180), the Ja tab
shows the child's name, title and counts; "Za roditelje" opens the grown-ups
gate, a wrong digit keeps it shut, and holding the named digit opens the
grown-ups area with the account's email and Obala's row; a reload shows the
gate again. Then the grown-up logs out from the area (#185): "Odjavi se", then
"Ostani prijavljen", closes the dialog and keeps them signed in; "Odjavi se"
twice shows the welcome screen (`/`). After that, Back leads to sign-in, not
the grown-ups area, and `/play` redirects to sign-in. The gate's helpers ([`grown-ups.ts`](browser/grown-ups.ts)) read
the target number from its heading, so any random draw works, and hold it with
Space, which the gate takes as a held finger. Each run signs up a fresh account.

[`chapter-results.spec.ts`](browser/chapter-results.spec.ts) is the phase 2 happy
path, on one fresh account. Na plaži's memory game is locked, also by URL, until
the lesson's ten cards are done. The test then plays the match game, and the
memory game by the cards' accessible names, so any shuffle works. It opens the
memory game by its URL, so the server renders it, and checks that both cards of
a pair show the same picture and that both games save. After a reload the lesson is done, the memory game has a star
and Obala's map shows Budva in progress. Right after the match game is saved,
Back to the chapter shows it completed, and the learner bar's Back link to
Budva, which the router has cached since the lesson, shows "2 od 3 urađeno": the
place picks up the save without a reload (#225). The same account checks the Riječi tab
(#236): before the lesson it shows the empty state, whose "Na mapu" leads to the
map, and Sastavi riječi by its URL says there are no words to learn from yet
(#299); after it, Budva's ten words, the same count as the Ja screen, and the hint
that more words wait in Budva. Vježbaj → Memorija then plays every pair to
"Bravo!", which shows "+1 srce", and whose "Nazad na riječi" returns to Riječi.
Its one write is `POST /api/v1/practice/memory/result`, and `GET /progress` is
unchanged but for one more heart: practice records only a heart (#276).
Vježbaj → Sastavi riječi (#299) then spells its 5 words from the pictures'
names, the first after a wrong tile that shakes back and fills no slot, to
"Bravo!" with "+1 srce". Its one write is `POST /api/v1/practice/spell/result`,
`GET /progress` changes only by that heart, and the top bar's "Srca" goes from 1
to 2.
Last, through the API on the same account (#277): a new account starts with no
stars or hearts; with Na plaži done Budva still has 0 stars, and Ljeto i
odjeća's lesson, Memory and Spoji take it to 1, 2 and 3 (`counts.stars` 3,
Budva's sticker), none of them earning a heart. A replay then earns one, two
more reach the cap of 5 a day, and past it a replay and a lesson seen again
still answer `200` with `heart_earned: false`, and `GET /progress` does not
change.

[`earl.spec.ts`](browser/earl.spec.ts) follows Earl, the guide eagle (#357),
on one fresh account, completing places through the API in between. On a first
visit he stands at Budva with no flight. With Budva completed he flies to Kotor
and lands beside it. With reduced motion he is at Ulcinj at once, never flying.
He never takes a tap: a tap where he stands reaches the map below him, and a
tap on Herceg Novi opens its card.
With the coast done he flies to Podgorica's dot in Obala's view, and stands at
Podgorica in Centralna Crna Gora. The map marks his phase (`data-phase`), so the
test waits for him to land and checks only where, never how long he takes.

[`english-interface.spec.ts`](browser/english-interface.spec.ts) checks the
English interface (#326), in `tablet-portrait` only, on one fresh account. The
welcome page's switch picks English, and sign-up, the profile setup, the map,
Budva, Na plaži and its lesson, the gate and the grown-ups area are found by
their English names: a smoke run of the key journey in English. The Coast and
"At the beach" have English names, while Budva and the taught words keep theirs,
marked `lang="sr-Latn-ME"`. The privacy policy opens in English. Switching to
Crnogorski in the grown-ups area re-renders the page at once. After signing
out, a fresh browser context that picked English signs in and gets Montenegrin,
because the account's choice replaces the cookie. The gate's helpers read the
number in either language.

[`offline.spec.ts`](browser/offline.spec.ts) proves offline play end to end
(#219, ADR 0010), in `tablet-portrait` only, on one fresh account and the
production build the stack serves. Through the API it records everything of
Budva but Na plaži's memory game, so the lesson is already recorded (only the
server opens a game) and the game is Budva's last step. Budva's screen, opened
online, has an active service worker controlling the page, and keeps the place
on the device: its pack in IndexedDB and both files of every word image in the
cache. Then `context.setOffline(true)`: Kotor, never opened, shows "Nema
interneta"; the offline map lists Budva and opens it and Na plaži; the lesson
plays all ten pictures, the memory game shows all twelve, and their Bravo
screens claim no reward. Nothing reaches the API while offline. Back online,
the queue sends the lesson and then the game, each with the active player's
`player_id`, both `200`, and Obala's map shows Budva completed and Kotor open.

Sign-up is limited to 10 an hour per IP. CI raises that to 20 for the test
stack only (`MONTELINGO_SIGN_UP_IP_LIMIT` in `.env`, written by `e2e.yml`);
production keeps 10. One CI run shares it: `auth.sh` uses 1 and the browser
tests 12, which leaves 7 for retries. A sign-up the request schema refuses
(`422`, such as `auth.sh`'s one without consent) is not counted (ADR 0004).

| Test                        | Sign-ups                                   |
| --------------------------- | ------------------------------------------ |
| `auth.sh`                   | 1                                          |
| `budva-journey`             | 2 (one per project)                        |
| `chapter-results`           | 2 (one per project)                        |
| `locked-places`             | 2 (one per project)                        |
| `second-account-signed-out` | 2 (`tablet-portrait` only, it is API only) |
| `earl`                      | 2 (one per project)                        |
| `english-interface`         | 1 (`tablet-portrait` only)                 |
| `offline`                   | 1 (`tablet-portrait` only)                 |

A new test that signs up must fit in that budget, or reuse an account another
test made. Locally the limit is 10, so a full run (13 sign-ups) needs the same
line in `.env` (`MONTELINGO_SIGN_UP_IP_LIMIT=20`) and the API restarted. If
repeated local runs hit the limit, run `docker compose restart api` to reset the
in-memory limiter.

```bash
docker compose up --build -d --wait
pnpm install
pnpm --filter @montelingo/e2e exec playwright install chromium
pnpm e2e:browser
pnpm e2e:browser --project=tablet-portrait   # one project only
docker compose down -v
```

Optional variable: `WEB_URL` (default `http://localhost:3000`). On a failed
test Playwright keeps a trace in `tests/e2e/test-results/`; open it with
`pnpm --filter @montelingo/e2e exec playwright show-trace <trace.zip>`.

The `e2e.yml` workflow runs the browser tests after `smoke.sh` and `auth.sh`. On
failure it uploads the Playwright traces and HTML report (`e2e-playwright`)
alongside the Compose logs (`e2e-compose-logs`).
