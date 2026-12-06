# ADR 0011: Interface Language and Content Language

- Status: Proposed (Accepted once the backend and frontend owners have reviewed it)
- Date: 2026-12-03

## Context

Epic #312 lets a grown-up switch the app's screens to English, for families who do not read Montenegrin. The app still teaches Montenegrin: the words, their images and audio, and the games do not change. Nothing past this ADR (#313) starts before it is merged. The epic and #313 call it ADR 0010, but that number went to offline behaviour, so it is 0011.

These facts from the code shape the decisions below:

- **All text is Montenegrin and inline.** Every screen writes its copy in the component. `<html lang="en">` is set for every page today, which is wrong for all of them.
- **`MONTENEGRIN` in `src/lib/locale.ts` is `sr-Latn-ME`.** It is the language of word text, used for sorting and for `lang` on words.
- **`me` is not a language subtag.** The epic uses `me` for Montenegrin. `Intl.PluralRules("me")` silently resolves to `en-GB`, so "2 riječi" would take the `other` form instead of `few`. `sr-Latn-ME` resolves to `sr` and gives `one`, `few` and `other`.
- **Content responses are the same for every account** (ADR 0005), so they can be cached. The offline pack (ADR 0010) stores them on the device.
- **Almost every page already reads cookies.** `/play` pages check the session with `getCurrentUser()` (`GET /auth/me`). The site header (on `/privatnost` and the password reset pages) and the sign-in and sign-up pages call `getAuthState()`. So every page is rendered per request, except the prerendered `/play/offline`. The proxy only checks that a session cookie exists.
- **The API sends three emails, all in Montenegrin:** the password reset (`auth/templates.py`), and the account-deleted and inactivity-warning emails of ADR 0008 (`account/templates.py`). They are the only text the API writes for a person to read.
- **Consent records the policy version** (ADR 0008). The policy text is `features/privacy/content/<version>.mdx`.
- **Some messages name a place in a Montenegrin case** (#373: "Put za Centralnu Crnu Goru još nije otvoren."). The accusative forms come from a small table keyed by content id.
- **`/play/offline` is prerendered at build time** and renders from the device's storage (ADR 0010). It cannot read a cookie on the server.

## Decisions

### The rule

- **Taught words and location names are never translated. Everything else is.**

| Text                                                              | In English mode                  |
| ----------------------------------------------------------------- | -------------------------------- |
| Buttons, forms, errors, game names, tabs, "Bravo", grown-ups area | English                          |
| Chapter titles ("Na plaži" → "At the beach")                      | English                          |
| Region names ("Obala" → "The Coast")                              | English                          |
| Location names (Budva, Skadarsko jezero, Durmitor / Žabljak)      | Original, never translated       |
| The 300 words on cards and in games, their images and audio       | Montenegrin, never translated    |
| Player names                                                      | As the grown-up typed them       |
| Privacy policy                                                    | English text of the same version |
| Password reset email                                              | The account's language           |

### Languages and codes

- **Two interface languages: `me` (Montenegrin, the default) and `en`.** The content language is always Montenegrin.
- **`me` and `en` are storage codes, not language tags.** They are what the account, the cookie and the catalog file names hold. Wherever a BCP 47 tag is needed (`<html lang>`, `Intl`, next-intl's formatting, ICU plurals), the web maps `me` to `sr-Latn-ME` and `en` to `en`. One function in `src/lib/locale.ts` does the mapping, and nothing passes `me` to `Intl`. Montenegrin plurals therefore use the `one`, `few` and `other` categories.

### Where the setting is kept

- **On the account: `users.locale`** (`NOT NULL`, default `'me'`, check `locale IN ('me', 'en')`), so a grown-up sees the same language on every device they sign in on (#314). `GET /auth/me` and the sign-in response include it. `PATCH /api/v1/account` with `{ "locale": "en" }` changes it. An unknown value is a `422`.
- **It belongs to the grown-up, not to a player.** A learning profile has no language (ADR 0007). The children's screens look the same for every player on a device.
- **Before an account exists, the `NEXT_LOCALE` cookie holds it.** The switch on the welcome, sign-in and sign-up pages sets the cookie (#323), and sign-up sends its value as `locale`. A missing or unknown cookie means `me`. The cookie is not HttpOnly, lasts a year, is `SameSite=Lax`, and holds no personal data. ADR 0008 is amended to allow it next to the session cookie.
- **The web renders from the cookie only.** After sign-in, and after `PATCH /account`, the web sets the cookie to the account's `locale`, so the account wins. Rendering never calls the API just to learn the language.
- **Accepted:** a change made on one device reaches another device at its next sign-in, not while its session lasts (30 days, ADR 0004). A family rarely changes language, and the alternative is an API call on every page.

### URLs and the library

- **One set of URLs for both languages.** There is no `/en/` prefix, and no translated paths (`/privatnost` stays). The language comes from the cookie, through `next-intl` without i18n routing. Reading the cookie makes no page dynamic that is not already (see Context).
- **Catalogs are `apps/web/messages/me.json` and `en.json`.** Keys are typed, so a missing key fails the type-check. A unit test fails if the two catalogs have different keys or a message does not parse as ICU (#317). The current Montenegrin text in the code becomes `me.json`. The English text comes from the Figma design, which is already in English, and follows its spelling consistently.
- **No text is built from pieces.** A message with a variable part is one ICU message with a placeholder (`{place}`, `{count, plural, …}`), so a translator sees the whole sentence.
- **A place inside a message keeps its case in Montenegrin only.** The `me` catalog's messages use the declined form (the #373 table, which moves next to the catalogs). English messages use the name as it is.
- **`/play/offline` reads the cookie on the client.** It is prerendered, so it ships both catalogs' offline messages and picks one from `NEXT_LOCALE` after it loads. It holds no personal data, so this does not change ADR 0010.

### Content names

- **The API returns both names.** Chapters get `title_en` next to `title`, and regions get `name_en` next to `name`, in `content.json`, the database, the content endpoints and `GET /progress` where it returns names (#315). The web picks one by the interface language (#324). Content responses stay the same for every account, so they stay cacheable (ADR 0005) and the offline pack needs no second copy.
- **Locations and words have no English name.** A location's `name` and a word's `text` are shown as they are in both languages.
- **We rejected choosing the name on the server** by the account's `locale`. Content responses would then differ by account, which breaks caching and the offline pack, and the API would need the language on every content request.

### `lang` attributes

- **`<html lang>` follows the interface language:** `sr-Latn-ME` or `en`.
- **Montenegrin text on an English screen is marked `lang="sr-Latn-ME"`,** so a screen reader says it in Montenegrin: every taught word (a small `<Word>` component, #317) and every location name. On a Montenegrin screen the attribute is inherited from `<html>`. We use `sr-Latn-ME` rather than `cnr`: screen readers and browsers do not support `cnr`, and `sr-Latn-ME` already identifies Montenegrin in Latin script.

### Email

- **Every email the API sends uses the account's `locale`.** Each template has both texts, next to the Montenegrin one it has today. The password reset is #316. A request for an email with no account sends nothing, as today.
- **The account-deleted email reads `locale` before the row is deleted,** in the same way it already reads the address. The inactivity warning reads it with the address. Both are added to #316, or to a follow-up ticket if #316 would grow past the epic's 300 lines.

### Privacy policy

- **One version, two texts.** `content/<version>.mdx` (Montenegrin) and `content/<version>.en.mdx` (English) are the same policy. `PRIVACY_POLICY_VERSION` stays one value shared with the API (#325).
- **`/privatnost` shows the text in the interface language.** A version with no English text yet falls back to the Montenegrin one. Once English ships, a test fails if a version has no English text.
- **Consent records the version, not the language.** A grown-up who accepted in English accepted the same version as one who accepted in Montenegrin. A material change gets a new version. Once English has shipped, the new version has both texts.
- **Both texts are reviewed together** by the lawyer (ADR 0008). Until then the English text keeps the same placeholder headings.

## API contract

| Method | Path                                  | operation_id                 | Change                                                                            |
| ------ | ------------------------------------- | ---------------------------- | --------------------------------------------------------------------------------- |
| GET    | `/api/v1/auth/me`                     | `auth_me`                    | `CurrentUser` adds `locale: "me" \| "en"`                                         |
| POST   | `/api/v1/auth/sign-in`                | unchanged                    | `CurrentUser` adds `locale`                                                       |
| POST   | `/api/v1/auth/sign-up`                | unchanged                    | takes optional `locale` (missing means `me`), returns it in `CurrentUser`         |
| PATCH  | `/api/v1/account`                     | `account_update` (new, #314) | body `{ "locale": "me" \| "en" }`, `200 CurrentUser`, `401`, `403`, `422`         |
| GET    | content routes and `/api/v1/progress` | unchanged                    | chapters add `title_en`, regions add `name_en`, wherever they have `title`/`name` |

- `PATCH /account` needs a session and passes the Origin check (ADR 0004), like the other account routes.
- The data export (ADR 0008) adds `locale` to `account`.

## Deferred

English meanings for words (`meaning_en`) and teaching English. Other interface languages. Cyrillic. Translated URLs. Each can be added later without changing this design.

## Consequences

- #314 adds `users.locale`, `PATCH /account`, `locale` on sign-up and in the export. #315 adds `title_en` and `name_en`. #316 sends every email in the account's language.
- #317 adds next-intl, the catalogs, the code-to-tag mapping, `<html lang>` and `<Word>`. #318–#322 move each area's text into the catalogs. #320 also marks location names with `lang`. #323 builds the switch and the cookie rules. #324 shows the English content names. #325 adds the English policy. #326 proves it end to end.
- ADR 0005 is amended: chapters and regions also have English names, and content responses stay identical for every account.
- ADR 0008 is amended: the web may store the `NEXT_LOCALE` cookie, the export includes `locale`, and the policy has one version in two languages, with consent recording only the version.

Every new screen puts its text in both catalogs, and the catalog test keeps them in step. A grown-up's choice follows them to every device they sign in on, and children's screens change language without a per-player setting. Content stays one cacheable set of responses, at the price of two name fields that every reader of the content ignores unless it shows them.
