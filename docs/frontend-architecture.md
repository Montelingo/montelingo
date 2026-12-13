# Frontend architecture conventions

This document defines how `apps/web` (Next.js 16 App Router, React 19, TypeScript, Tailwind) is organized. It is the frontend counterpart to [FastAPI modular-monolith boundaries and rules](fastapi-modular-monolith.md): features are the frontend equivalent of backend modules, routes are the equivalent of routers, and `@app/api-client` is the only bridge between the two.

Rules marked **(enforced)** fail CI through `pnpm lint:web` or `pnpm typecheck:web`. `pnpm lint:web` runs with `--max-warnings 0`, so lint warnings fail CI too. Everything else is enforced in code review.

## 1. Folder structure

### 1.1 Layout

```text
apps/web/src/
  proxy.ts                          # runs before matched requests; protected-route fast path (§5.4)
  mdx-components.tsx                # required by @next/mdx; each .mdx gets its styles where it is rendered
  app/                              # routing only: pages, layouts, loading/error/not-found files
    layout.tsx                      # <html lang>, <body>, the skip link and the messages; no header (§3.3, §5.4)
    globals.css
    error.tsx
    not-found.tsx                   # renders the site header itself (§5.4)
    (welcome)/                      # the way in: full screen in WelcomeFrame, no site header (§5.4)
      layout.tsx                    # <main lang="sr-Latn-ME"> and the welcome frame with the map's art
      loading.tsx
      error.tsx
      page.tsx                      # the welcome, or the family's way back to the map
      sign-in/
      sign-up/
    (site)/                         # the site's pages, under the site header
      layout.tsx
      (auth)/                       # forgot-password and reset-password
      account/
      privatnost/                   # the privacy policy, readable signed out (features/privacy)
    (learner)/                      # the learner area: full screen, its own chrome (§8)
      layout.tsx
      loading.tsx
      error.tsx
      not-found.tsx
      (offline)/
        play/
          offline/
            page.tsx                # static: what the service worker shows offline (§5.4)
      play/
        layout.tsx                  # the area's session check (§5.4)
        loading.tsx
        page.tsx                    # the map: every region (§8.2)
        welcome/
          page.tsx                  # the child's profile setup
        prizes/
          page.tsx                  # the Prizes tab: a sticker per place (§8.2)
          loading.tsx
        me/
          page.tsx                  # the Ja tab: the child's buddy, name and counts (§8.2)
          loading.tsx
          grown-ups/
            page.tsx                # the grown-ups area, behind the gate (§8.2)
            loading.tsx
        [regionId]/
          page.tsx                  # a region: its locations
          loading.tsx
          [locationId]/
            page.tsx                # a place: a card per chapter
            loading.tsx
    api/
      [...path]/
        route.ts                    # same-origin proxy to the API (§5.3); the only route under app/api
    lessons/
      page.tsx
      loading.tsx
      [lessonId]/
        page.tsx
        error.tsx
  features/                         # one folder per feature/domain
    lessons/
      api/
        lessons-api.ts              # typed adapter over @app/api-client
        lessons-api.test.ts
      components/
        LessonCard.tsx
        LessonCard.test.tsx
        LessonList.tsx
        LessonListSkeleton.tsx
      hooks/
        use-answer-input.ts
        use-answer-input.test.ts
      model/
        lesson.ts                   # domain types + pure business logic
        lesson.test.ts
        scoring.ts
        scoring.test.ts
      schemas.ts                    # runtime validation of API data and form input
      errors.ts                     # feature-specific error → message mapping
      index.ts                      # the feature's public API
      server.ts                     # the feature's server-only public API (only if it has server-only code)
      edge.ts                       # the feature's side-effect-free API: pure functions and constants (only if needed)
      content/                      # long text kept as Markdown (.mdx), compiled into the build (features/privacy)
  i18n/                             # the interface language and its catalogs (§3.3)
  components/
    ui/                             # shared, domain-free primitives (TextField, SubmitButton, TileBadge, Word)
  hooks/                            # shared, domain-free hooks (use-media-query)
  lib/                              # shared utilities: API clients and proxy (§5.3), cn, fonts, kid colours (§8.1), locale
    fonts/                          # the font files fonts.ts loads, and their licence
apps/web/messages/                  # me.json and en.json, the message catalogs (§3.3)
```

`lib/` holds domain-free utilities. Most are framework-agnostic, but the API modules are tied to where they run: `api.ts` and `api-config.ts` are server-only (`import "server-only"`, which fails the build if a Client Component imports them), and `browser-api.ts` is browser-only.

### 1.2 Feature folders own their vertical slice

A feature folder (`src/features/<feature>/`) owns everything that exists because of that feature: UI, hooks, schemas, API adapters, domain logic, and tests. When you delete a feature folder, the feature should be gone and nothing else should break except the routes that composed it.

Name features after domain concepts (`lessons`, `vocabulary`, `progress`, `accounts`), not after technical layers (`forms`, `modals`, `tables`).

### 1.3 Shared folders contain only genuinely reusable primitives

Something belongs in `src/components/ui`, `src/hooks`, or `src/lib` only if **all** of these hold:

- it has no knowledge of any domain concept (no lessons, scores, accounts, and no API response types)
- at least two features use it, or it is a design-system primitive (button, input, dialog)
- its props and arguments make sense without reading any feature's code

```tsx
// ✅ src/components/ui/Button.tsx: domain-free primitive
type ButtonProps = React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "primary" | "secondary";
};

// ❌ src/components/ui/LessonButton.tsx: knows about lessons, so it belongs in features/lessons
```

When in doubt, keep the code in the feature. Move it to a shared folder when a second feature actually needs it, not in anticipation.

### 1.4 Dependency direction **(enforced)**

```text
app/  ──▶  features/<x>/index.ts  ──▶  components/ui, hooks, lib, @app/api-client
```

- `app/` may import from features and shared folders.
- A feature may import shared folders and **another feature's public API only** (`@/features/progress`, `@/features/progress/server`, or `@/features/progress/edge`, never `@/features/progress/model/streak`).
- Shared folders (`components/`, `hooks/`, `lib/`) must never import from `features/` or `app/`.
- Inside a feature, use relative imports (`../model/scoring`).

- `src/proxy.ts` follows the rules for `app/`.

ESLint (`no-restricted-imports`) rejects deep imports into another feature (anything under `@/features/<name>/` except `server` and `edge`) and any import from `@/features` in shared folders. Other features also may not import values from the auth barrel, `@/features/auth`, which exports the sign-in forms and the browser API client: they use `@/features/auth/edge` (`PLAY_PATH`, `signInHref()`) or `@/features/auth/server`. A feature module can end up in the browser bundle, and the barrel would bring the forms and the client with it.

## 2. Routes and pages orchestrate, features decide

`page.tsx` and `layout.tsx` files do only four things:

1. read route params and search params
2. call feature entry points (loaders or adapters) to fetch data
3. compose feature components
4. decide route-level concerns: metadata, `notFound()`, `redirect()`

They contain **no game or domain business logic**: no scoring, no answer checking, no progression rules, no response mapping.

```tsx
// ✅ src/app/lessons/[lessonId]/page.tsx
import { notFound } from "next/navigation";

import { LessonPlayer, getLesson } from "@/features/lessons";

type LessonPageProps = {
  params: Promise<{ lessonId: string }>;
};

export default async function LessonPage({ params }: LessonPageProps) {
  const { lessonId } = await params;
  const lesson = await getLesson(lessonId);

  if (lesson === null) {
    notFound();
  }

  return <LessonPlayer lesson={lesson} />;
}
```

```tsx
// ❌ business logic in the route
export default async function LessonPage({ params }: LessonPageProps) {
  const raw = await unwrap(getApiClient().GET("/api/v1/lessons"));
  const passed = raw.items.filter((item) => item.score >= 0.8).length; // scoring rule in a page
  // ...
}
```

Game and domain rules live in `features/<x>/model/` as **pure functions** (no React, no fetch, no `Date.now()` without injection). Pure functions can be unit-tested exhaustively without rendering anything:

```ts
// src/features/lessons/model/scoring.ts
export type AnswerResult = { correct: boolean; attempts: number };

export function scoreLesson(results: readonly AnswerResult[]): number {
  if (results.length === 0) {
    return 0;
  }
  const firstTry = results.filter((r) => r.correct && r.attempts === 1).length;
  return firstTry / results.length;
}
```

## 3. Components

### 3.1 Presentational components take typed domain props

Presentational components receive **feature domain types** (defined in `model/`), never API response types. The adapter (§5) is the only place where the API shape is converted to the domain shape. As a result, a renamed backend field changes one adapter, not every component.

```tsx
// ✅ src/features/lessons/components/LessonCard.tsx
import type { LessonSummary } from "../model/lesson";

type LessonCardProps = {
  lesson: LessonSummary;
  onStart: (lessonId: string) => void;
};

export function LessonCard({ lesson, onStart }: LessonCardProps) {
  return (
    <article aria-labelledby={`lesson-${lesson.id}-title`}>
      <h2 id={`lesson-${lesson.id}-title`}>{lesson.title}</h2>
      <p>{lesson.wordCount} words</p>
      <button type="button" onClick={() => onStart(lesson.id)}>
        Start lesson
      </button>
    </article>
  );
}
```

```tsx
// ❌ coupled to the wire format
import type { Schemas } from "@app/api-client";

export function LessonCard({
  resource,
}: {
  resource: Schemas["LessonResource"];
}) {
  return <h2>{resource.title.en}</h2>; // knows about snake_case, localization envelope, etc.
}
```

Rules:

- Declare props with a named `type <Component>Props`. Avoid `React.FC`.
- Pass callbacks (`onStart`) instead of having presentational components call adapters or routers.
- Keep components small. If a component needs a comment to explain a section, extract that section.

### 3.2 Server and client component boundaries

Components are **Server Components by default**. Add `"use client"` only when a component needs at least one of:

- state or effects (`useState`, `useReducer`, `useEffect`)
- event handlers (`onClick`, `onChange`, …)
- browser-only APIs (`window`, `localStorage`, `IntersectionObserver`, audio playback)
- a client-only library

Push the boundary as far down the tree as possible. Mark the interactive leaf, not the page:

```tsx
// src/features/lessons/components/LessonPlayer.tsx: server component, renders static content
import { AnswerForm } from "./AnswerForm";

export function LessonPlayer({ lesson }: { lesson: Lesson }) {
  return (
    <section aria-labelledby="lesson-title">
      <h1 id="lesson-title">{lesson.title}</h1>
      <AnswerForm exercises={lesson.exercises} />
    </section>
  );
}
```

```tsx
// src/features/lessons/components/AnswerForm.tsx: client component, owns interaction
"use client";

import { useAnswerInput } from "../hooks/use-answer-input";
// ...
```

Rules:

- Never put `"use client"` on `page.tsx` or `layout.tsx`. If a page needs interactivity, extract a client component. The one exception is `error.tsx`, which Next.js requires to be a client component.
- Props that cross from server to client must be serializable: plain objects, arrays, strings, numbers, booleans, `null`. No class instances, functions, or `Date` objects (pass ISO strings).
- Server-only values (`API_INTERNAL_BASE_URL`, secrets) are read only in server code. Modules that read them start with `import "server-only"`. Client-visible configuration must use the `NEXT_PUBLIC_` prefix.

### 3.3 Text and languages

The screens can be in Montenegrin or English. The app always teaches Montenegrin ([ADR 0011](adr/0011-interface-language.md)). The rule: **taught words and location names are never translated, and never in a catalog.** Everything else is a message in `apps/web/messages/me.json` and `en.json`.

- **The language** is the `NEXT_LOCALE` cookie, `me` or `en` (`src/lib/locale.ts`). Anything else means `me`. There is no `/en/` prefix: [next-intl](https://next-intl.dev) runs without i18n routing, and `src/i18n/request.ts` reads the cookie through `getRequestLocale()` (`src/i18n/server.ts`). `me` and `en` are storage codes. Every `lang` attribute and every `Intl` call gets `languageTag(locale)`, which is `sr-Latn-ME` or `en`, because `Intl` reads `me` as English and Montenegrin plurals need `few`. next-intl's own locale is that tag. The browser writes the cookie (`writeLocaleCookie()`, `src/lib/locale-cookie.ts`): auth's `LanguageSwitch` does, then `router.refresh()` renders the page in the new language and keeps client state. Signed in, the switch saves the account's `locale` first and keeps the old language if that fails. `signIn()` writes the account's `locale`, so the account wins over the browser after sign-in, and sign-up sends the current one. The switch is for grown-ups only: the welcome frame (from the `(welcome)` layout) and the grown-ups area.
- **The root layout** sets `<html lang>` to the interface language and wraps the page in `NextIntlClientProvider`, so client components get the messages too. Every screen's text comes from the catalogs, so `<html lang>` is right for it; only taught words and location names are marked `lang="sr-Latn-ME"`. Region names and chapter titles are in the interface language: the API sends both (`name` / `name_en`, `title` / `title_en`), and `contentName()` (`features/map/model/content.ts`) picks one where the content adapter maps the response, from the request's `getRequestLocale()`. No component chooses. A place kept offline keeps the chapter titles of the language it was kept in. The privacy page shows the policy text in the interface language (#325); a version without an English text shows the Montenegrin, marked `lang="sr-Latn-ME"`.
- **Adding a message.** Put the text in both catalogs under the feature's namespace (`home.signedOut.title`), then read it with `useTranslations("home.signedOut")` in a server or client component, or `getTranslations()` in an async server function. Keys are typed (`src/i18n/next-intl.d.ts`), so a misspelt key, or one in `me.json` but missing from `en.json`, fails the type-check. A key only in `en.json` passes it: `src/i18n/catalogs.test.ts` catches that, an empty message, and one that does not parse as ICU. A message is a whole sentence: a variable part is a placeholder (`{place}`) or an ICU plural (`{count, plural, one {# riječ} few {# riječi} other {# riječi}}`), never text joined from pieces. English comes from the Figma copy, with British spelling and curly apostrophes ("I’m new"), as the English already in the app has. The welcome screen's English (#317) has not been checked against Figma yet.
- **Montenegrin text on any screen** goes through `<Word>` (`components/ui/Word.tsx`), which marks it `lang="sr-Latn-ME"` so a screen reader on an English screen says it right: every taught word and every location name. `MONTENEGRIN` is for that text only, never for the interface. The `Intl.PluralRules(MONTENEGRIN)` helpers some features still have (Bravo, the memory game) are Montenegrin copy waiting for its ticket, which replaces them with ICU plurals.
- **Model code that produces text** (validation, error mapping) returns it through a translator it is given, so it stays pure and the state holds text ready to show. Auth's `validateSignIn(form, t)` and `toAuthFormError(error, { t })` take an `AuthTranslate` (`model/messages.ts`), a typed `auth.messages` key to text; `useAuthForm()` passes `useTranslations("auth.messages")`. A rule's message in a zod schema is that key, never the text. Or the state holds a typed catalog key and one component turns it into text, so it follows a language switch: the profile setup's `error` (`SetupError`, shown by `SetupErrorText`).
- **Tests** render a component that reads messages with `renderWithIntl()` (`src/i18n/testing.tsx`), in `me` by default or `{ locale: "en" }`, and check both languages where the text changes. A hook takes `IntlTestProvider` as its `wrapper`, and a page that calls `getTranslations()` mocks `next-intl/server` with `nextIntlServerMock()`, since it only runs in a React Server render. Auth's `testing.ts` has its messages by key (`validationMessages`, `authErrorMessages`) as the catalog renders them.

## 4. Hooks and state

### 4.1 Where state lives

| Kind of state                                  | Where it lives                                                          |
| ---------------------------------------------- | ----------------------------------------------------------------------- |
| Server data (lessons, progress, account)       | Fetched in Server Components via feature adapters, passed down as props |
| Shareable UI state (filters, tab, page cursor) | URL search params, read in the page and passed to the feature           |
| Local interaction state (current answer, open) | `useState` / `useReducer` inside the feature's client component or hook |
| Game session state (current exercise, streak)  | A `useReducer` whose reducer is a pure function in `model/`             |
| Cross-feature client state                     | Avoid. Needs an ADR before introducing a global store or context        |

Do not add a global state library or cross-feature React context without an ADR in `docs/adr/`.

### 4.2 Hooks

- A hook is named `useXxx`, lives in `features/<x>/hooks/use-xxx.ts` (or `src/hooks/` if domain-free), and has a single responsibility.
- Hooks orchestrate React state and call into `model/` for decisions. They do not contain business rules:

```ts
// src/features/lessons/hooks/use-lesson-session.ts
"use client";

import { useReducer } from "react";

import { initialSession, lessonSessionReducer } from "../model/session";
import type { Lesson } from "../model/lesson";

export function useLessonSession(lesson: Lesson) {
  const [state, dispatch] = useReducer(
    lessonSessionReducer,
    lesson,
    initialSession,
  );

  return {
    state,
    submitAnswer: (answer: string) =>
      dispatch({ type: "answer-submitted", answer }),
    skip: () => dispatch({ type: "exercise-skipped" }),
  };
}
```

`lessonSessionReducer` is a pure function in `model/session.ts` and has its own unit tests, so the hook stays thin.

- Hooks never return raw API responses. They return domain types.
- Hooks follow the rules of hooks, and React Compiler-aware checks (no mutating props or state, no reading refs during render, no `setState` directly in an effect) are enforced by `eslint-plugin-react-hooks` **(enforced)**.
- `useEffect` is for synchronizing with external systems (timers, audio, subscriptions). It is never used to derive state from props (compute it during render instead) or to fetch data that a Server Component can fetch.

## 5. Data access

### 5.1 One path to the API

All HTTP access to the FastAPI backend goes through `@app/api-client`: a typed [`openapi-fetch`](https://openapi-ts.dev/openapi-fetch/) client whose paths, parameters, and response bodies are **generated from the FastAPI OpenAPI schema** by `openapi-typescript` (see [ADR 0002](adr/0002-openapi-contract-and-client-generation.md) and [API conventions](architecture/api-conventions.md)). CI (`pnpm contract:check`) fails if the generated client drifts from the backend.

Components, hooks, and pages never call `fetch` against the API directly and never hand-write API response types.

```text
page.tsx ──▶ features/<x>/api/<x>-api.ts ──▶ @app/api-client (generated) ──▶ FastAPI
                     │
                     └── maps API types → model/ domain types, validates where needed
```

### 5.2 Feature adapters

Each feature has an adapter module in `api/` that:

1. calls the typed client (`getApiClient().GET("/api/v1/...")`) and passes the result to `unwrap()`, which returns the typed success body or throws `ApiClientError`
2. maps the API shape (`snake_case`, localization envelopes, cursors) to the feature's domain type
3. lets `ApiClientError` propagate, or converts expected cases (such as 404 → `null`) into typed results. A feature whose `errors.ts` owns a not-found code may call `notFound()` there instead, as `features/map` does for `content_not_found`

```ts
// src/features/lessons/api/lessons-api.ts
import { ApiClientError, type Schemas, unwrap } from "@app/api-client";

import { getApiClient } from "@/lib/api";
import type { Lesson } from "../model/lesson";

function toLesson(resource: Schemas["LessonResource"]): Lesson {
  return {
    id: resource.id,
    title: resource.title.en,
    wordCount: resource.word_count,
    publishedAt: resource.published_at,
  };
}

export async function getLesson(lessonId: string): Promise<Lesson | null> {
  try {
    const resource = await unwrap(
      getApiClient().GET("/api/v1/lessons/{lesson_id}", {
        params: { path: { lesson_id: lessonId } },
      }),
    );
    return toLesson(resource);
  } catch (error) {
    if (error instanceof ApiClientError && error.status === 404) {
      return null;
    }
    throw error;
  }
}
```

The API contract guarantees every documented JSON response has a precise generated type (a backend contract test enforces it), so adapters do not re-validate API responses. If a response type is ever imprecise, fix the FastAPI response model instead of adding a schema on the frontend.

The exception is `src/features/map`: the map draws and links places from content ids and server-decided states, so its adapters parse every content and progress response with the Zod schemas in `features/map/schemas.ts` before `model/` maps them to domain types. A response that breaks the contract fails there, in one place. Each schema `satisfies` its generated type, so the generated types stay the only response types and the schemas only add what TypeScript cannot check (the slug format, UUIDs, integer bounds).

Use runtime validation (a Zod schema in `schemas.ts`) when data crosses a boundary TypeScript cannot check:

- data comes from `localStorage`, URL params, `postMessage`, or form input

`src/features/auth/schemas.ts` (the sign-in, sign-up, and password-reset forms) is the reference. The schema mirrors the API's request rules so most mistakes are caught before a round trip. A pure function in `model/` runs it and returns `{ ok: true, data }` or `{ ok: false, fieldErrors }`. The API stays authoritative, and `errors.ts` maps its `validation_error` details onto the same fields. Do not duplicate types the generator already provides.

### 5.3 Server-side and browser-side calls

There are two clients, one per runtime. Adapters take the client from one of them and never read `process.env` or build URLs themselves.

| Where the code runs                                          | Client                                                        | How it reaches the API                                                       |
| ------------------------------------------------------------ | ------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| Server Components, route handlers (`src/lib/api.ts`)         | `getApiClient()`, or `getApiClient({ forwardCookies: true })` | Directly over the internal network, at `API_INTERNAL_BASE_URL`               |
| Client Components, event handlers (`src/lib/browser-api.ts`) | `getBrowserApiClient()`                                       | The same-origin proxy: `/api/*` on the web origin, which forwards to the API |

Use a **server-side call** to read data while rendering. It is the default (§4.1), and it keeps the round trip on the internal network. Server-side calls are reads only. Pass `forwardCookies: true` when the API must see the signed-in user. The client then sends the incoming request's `Cookie` header to the API.

Use a **browser-side call** for mutations and anything else triggered by the user (sign-in, sign-out, submitting an answer). The browser sends the session cookie itself, the API sees the real `Origin` for its CSRF check ([ADR 0004](adr/0004-session-based-authentication.md)), and every `Set-Cookie` the API returns reaches the browser.

Rules:

- Server-side calls (`getApiClient()`) are reads only (`GET`, `HEAD`). They send no `Origin` or `Referer`, so the API's Origin check (#37) rejects any `POST`, `PUT`, `PATCH`, or `DELETE` from server code, and a `Set-Cookie` the API returns to server code never reaches the browser. They also send no `X-Forwarded-For`, so the API sees the web container's address, not the user's (see [Client IP](#client-ip)).
- Never call `getApiClient({ forwardCookies: true })` inside a cached scope (`unstable_cache`, `"use cache"`). The response depends on the user's cookies, so caching it would serve one user's data to another.
- `src/lib/api.ts` is server-only, so a Client Component cannot import it (the build fails). An adapter that runs in the browser takes its client from `getBrowserApiClient()`.
- A feature exports its server-side adapters (the ones built on `getApiClient()`) from `server.ts`, never from `index.ts` (§7.3).

#### Base URL

`src/lib/api-config.ts` is the only place that knows the API's internal address and the only place that parses it. `getApiInternalBase()` returns its origin and path prefix (used by the proxy), and `getApiInternalBaseUrl()` returns the same value as one URL string (used by `getApiClient()`). Both read `API_INTERNAL_BASE_URL` on every call, so one built image can target any API, and fall back to `http://localhost:8000` for local `pnpm dev`. The parsed value is reused until the variable changes. They throw on a value that is not an absolute `http(s)` URL, or that contains credentials, a query string, or a fragment. `@app/api-client` has no default: `createApiClient()` requires a `baseUrl`, and the browser client passes `window.location.origin`.

#### The same-origin proxy

`src/app/api/[...path]/route.ts` forwards every `/api/*` request on the web origin to `API_INTERNAL_BASE_URL`. The forwarding logic is a pure function, `proxyApiRequest()` in `src/lib/api-proxy.ts`, with unit tests over a mocked `fetch`. `/api/*` on the web origin belongs to the proxy. Do not add other route handlers under `src/app/api/`.

- **Target:** the raw request path and query string are appended to the base URL, so a base path prefix (`http://api:8000/backend`) is kept. Paths that leave `/api/` after decoding (`/api/%2e%2e/…`, `..%2f`, `%5c`) get a local `404 not_found` envelope and never reach the API.
- **Request:** the method, body, query string, and only these headers are forwarded: `Accept`, `Accept-Language`, `Content-Type`, `Cookie`, `Origin`, `Referer` (the API's CSRF fallback when `Origin` is absent), `If-None-Match` and `If-Modified-Since` (so the API can answer `304`), `User-Agent`, and `X-Request-Id`. The proxy sets `X-Forwarded-For` itself, to the one client IP it resolved, or sends none (see [Client IP](#client-ip)). Everything else is dropped, including hop-by-hop headers, `Host`, the client's `X-Forwarded-*` (clients can spoof it), and `Authorization`, because authentication is the session cookie only ([ADR 0004](adr/0004-session-based-authentication.md)). An `X-Request-Id` that does not match the API's format (`^[A-Za-z0-9._:-]{1,128}$`) is replaced with a new UUID.
- **Request body:** bodies are buffered, which suits the API's small JSON payloads, up to 1 MiB (`API_PROXY_MAX_BODY_BYTES`). A larger `Content-Length` gets `413 bad_request` (the code the API uses for `413`) before anything is read. Bodies without one (chunked) are counted as they arrive, and the proxy stops reading and answers `413` as soon as they cross the limit. In both cases the API is never called. A body stream that fails gets `400 bad_request`.
- **Response:** the status, body, every `Set-Cookie` header (one header per cookie), `X-Request-Id`, and the other API headers are returned. Hop-by-hop headers, headers named in `Connection`, and `Content-Encoding`/`Content-Length` are stripped, because `fetch` has already decompressed the body. A `304` is returned with no body, like `204`, `205`, and any `HEAD` response. Redirects are passed through, not followed. A `Location` is resolved against the upstream URL, as the browser would resolve it. If it lands on the API origin, it becomes a web-origin path (with query and fragment), and a path into the API (`<base path>/api/…`) also loses the base path, so the internal host never reaches the browser and the browser stays on the proxy. A `Location` on any other origin, or one that does not parse, is passed through unchanged.
- **Failures:** when the API is unreachable the proxy answers `502`, and when the API's response headers do not arrive within 30 seconds (`API_PROXY_TIMEOUT_MS`) it answers `504`. Both use code `service_unavailable`. The timeout starts after the request body has been read and ends once the headers arrive, so a slow upload is not counted and a response body still streaming back is never cut off. An invalid `API_INTERNAL_BASE_URL` or `TRUSTED_PROXY_HOPS` makes the proxy answer `500 internal_server_error` instead of Next's HTML error page. Every proxy failure uses the shared error envelope and the request's `X-Request-Id`, so `unwrap()` throws `ApiClientError` exactly as it does for API errors. The unreachable, timeout, and misconfiguration failures are logged on the server. A client that disconnects, during the upload or while the response streams, cancels the API call and is not logged.
- Next.js redirects `/api/...` paths with a trailing slash (`308`) before the proxy runs. API routes never end in a slash, so this has no effect.

A route handler is used instead of `rewrites` or middleware because it reads the base URL at runtime, controls which headers cross in each direction, returns the error envelope when the API is down, and can be unit-tested. A middleware rewrite exposes the internal URL in its `x-middleware-rewrite` response header.

#### Client IP

The API's per-IP rate limits (#37) need the user's address, but the API's TCP peer is the web container. The proxy therefore sends the client IP in `X-Forwarded-For`, as exactly one address that replaces whatever the client sent, never appended to it. When it cannot resolve a trustworthy address, it sends no `X-Forwarded-For` at all.

- **Source:** in production, a TLS-terminating edge or load balancer sits in front of the web container and appends the address of its peer to `X-Forwarded-For`. `TRUSTED_PROXY_HOPS` is the number of such proxies: `1` for a single load balancer, `2` for a CDN in front of a load balancer. Each one appends one entry, so the proxy takes the entry `TRUSTED_PROXY_HOPS` positions from the right. Everything to its left was written by the client and is ignored.
- **Parsing:** IPv6 brackets and an IPv4 `:port` are stripped, an IPv4-mapped IPv6 address (`::ffff:203.0.113.7`) becomes IPv4, and IPv6 is written in canonical form, so one client is one rate-limit key. If the header has fewer entries than `TRUSTED_PROXY_HOPS`, or the entry is not a valid IP address, no `X-Forwarded-For` is sent.
- **Configuration:** `getTrustedProxyHops()` in `src/lib/api-config.ts` reads `TRUSTED_PROXY_HOPS` on every call and defaults to `0` when it is unset or blank. Any value other than an integer from 0 to 10 throws, and the proxy answers `500 internal_server_error` as it does for an invalid `API_INTERNAL_BASE_URL`.
- **Deployment requirements:** every trusted proxy must append its peer's address to `X-Forwarded-For`, not pass the client's value through unchanged. nginx's `$proxy_add_x_forwarded_for` appends, and so does AWS ALB in its default `append` mode (not `preserve`). The web container must be reachable only through that edge. A request that reaches it directly can plant any address at the trusted position.
- **API side:** the API (#37) trusts `X-Forwarded-For` only on connections from the web container's address, so a client that reaches the API directly cannot set it either.
- **Local development:** `pnpm dev` and Docker Compose have no edge and use `0`. The proxy sends no `X-Forwarded-For`, the API sees the web server's address, and all local requests share one rate-limit bucket. That is expected.

The proxy cannot use the socket address instead. Before a route handler runs, Next.js fills in a missing `X-Forwarded-For` with the TCP peer's address (`req.headers['x-forwarded-for'] ??= socket.remoteAddress`), and the handler only sees the resulting header. It cannot tell that value from one the client sent, so with no trusted proxy in front there is no address the proxy can vouch for.

### 5.4 Authentication

Authentication is the API's session cookie, `montelingo_session` by default ([ADR 0004](adr/0004-session-based-authentication.md)). It is HttpOnly, so only the API sets and clears it. The web app never reads its value: it checks that the browser sent it and forwards it to `GET /api/v1/auth/me` to learn who is signed in. `src/features/auth` owns all of it.

#### The cookie name

The API lets `MONTELINGO_SESSION_COOKIE_NAME` rename the cookie (`session_cookie_name` in `apps/api/app/core/config.py`). The web app reads the same variable, with the same default, through `getSessionCookieName()`, at runtime on every call. It is not a `NEXT_PUBLIC_` variable, so the build does not inline it, and the proxy sees the running server's environment. Set it for both apps or for neither: in Docker Compose both read the shared `.env`. If only the API had it, the proxy would never find the session and every protected page would loop back to sign-in. `session-cookie.test.ts` checks that the web default matches the API's default and variable name.

#### Reading the current user on the server

Two server-only functions from `@/features/auth/server` answer "who is signed in?". Both are wrapped in React `cache()` and share one `/auth/me` call per request, so the header and a page can each ask. The call skips the API when there is no session cookie and gives up after `CURRENT_USER_TIMEOUT_MS` (3 seconds).

| Function           | Signed in     | Signed out (no cookie, or `401`) | Lookup failed (API error, unreachable, timeout) | Use it for                                                                               |
| ------------------ | ------------- | -------------------------------- | ----------------------------------------------- | ---------------------------------------------------------------------------------------- |
| `getCurrentUser()` | `CurrentUser` | `null`                           | throws to the route's `error.tsx`               | Protected pages: a failure must not look like "signed out"                               |
| `getAuthState()`   | `signed-in`   | `signed-out`                     | `{ status: "unavailable" }`, logged once        | UI that must render anyway (the site header), and pages where unknown means "signed out" |

A lookup only happens when the browser sent a session cookie, so `unavailable` always means "there is a cookie the API could not check".

- **The site header** (`SiteHeader`, in `(site)/layout.tsx` and the root `not-found.tsx`) renders its shell and brand at once. Only the account controls wait for `getAuthState()`, inside their own `<Suspense>` boundary with a same-size placeholder, so a slow API never holds the page and nothing shifts when they arrive. Its text is in the catalogs (`auth.nav`, `auth.signOut`), in the interface language. Signed out, the controls are "Sign in" and "Sign up". Signed in, they are the email (linking to `/account`) and "Sign out". When the lookup fails they are "Sign out" alone: "Sign in" would tell a signed-in user they are signed out (and could leave a live session behind on a shared device), and the email is not verified.
- **The home page** (`/`, `(welcome)/page.tsx`, no site header) uses `getAuthState()` too, through `loadHomeView()` in `@/features/home/server`, which turns the session and the child profile into a `HomeView`. Signed out, it is the welcome with "Nov sam" and "Imam nalog". Signed in, it shows the child and "Nastavi istraživanje", with the account and "Odjavi se". When the lookup fails it is the welcome with "Odjavi se" under it, for the same reason as the header.
- **Sign-in and sign-up** (`(welcome)/sign-in/`, `(welcome)/sign-up/`, full screen in the welcome frame like `/`, with a round Back button to it) use `getAuthState()` and treat `unavailable` as signed out, so a visitor with a stale cookie still gets the form. If the API is down, submitting the form says so. Sign-in with a known notice (`?notice=password-updated`) skips the check and shows the form even to a signed-in user (§12).
- **Protected pages** use `getCurrentUser()`. A failed lookup reaches the error boundary, which offers a retry. Treating it as signed out would send a signed-in user to sign in.

`getAuthState()` logs a failure with `console.error("auth_current_user_unavailable reason=… request_id=…")`, where the reason is `status_<code>`, `unreachable`, `timeout`, or `unexpected`. It lets Next.js's own control-flow errors through (`unstable_rethrow`), such as the one `cookies()` throws to mark a route dynamic.

#### Every page is rendered per request

**Every route is dynamic.** The site's pages (in `src/app/(site)/`) and the 404 page render the header, which reads the request's cookies; the learner area (`src/app/(learner)/play/`) checks the session in its layout. Do not use `export const dynamic = "force-static"`, `revalidate` (ISR), or other static rendering on a page: the header, or the learner area's sign-in check, would be rendered once, for nobody, and served to everyone. A new route group outside both must decide this for itself, and is dynamic as soon as anything in it reads cookies or headers.

The one exception is `/play/offline` (`src/app/(learner)/(offline)/play/offline/`), which is `force-static`: it is built once, holds nothing of any account, and needs no session (the proxy lets it through). Its route group keeps it outside `play/layout.tsx`. The service worker (`public/sw.js`, ADR 0010) caches it with the app shell (`/_next/static/*`, the icons and the manifest) and serves it for any page under `/play` the network cannot load. It never caches a page rendered on the server, an `/api/*` response, or anything but a same-origin `GET`. Word images with their hash (`/media/words/*?v=`) are cache-first in a cache of their own, `montelingo-words`, not tied to a deploy. When a place's screen opens, `KeepPlaceOffline` (mounted by its page) stores the place's offline pack in IndexedDB: its chapters and words, and each player's last chapter states, by player id (no name, no counts). It also caches both files of every word image the place needs, deletes the cached images no pack needs any more, and asks for persistent storage (`keepPlaceOffline()` in `model/device-data.ts`). Every place opened stays, with no count limit (ADR 0010). A picture that is not cached fails offline, and `WordImage` draws `PlaceholderArt` instead. It is registered in production builds only, as `/sw.js?v=<deploy>`, so each deploy is a new worker that takes over on the app's next launch. The browser keeps the URL the child asked for, and `OfflinePlay` reads it with the device's offline data (#380): the map lists the places kept for the active player, and a kept place, its chapters, its lesson and the games its pack's state opens render with the same components as online (`offlineScreenFor()` in `model/offline-screens.ts`). The pack's state only moves a lesson to `done` or an open game to `completed`; it never opens anything. A lesson or game finished there goes into the queue (`queueResult()`), and its Bravo shows no name, heart or star. The page sends the queue when the network is back. Every other screen shows `OfflineScreen`: Earl, the guide eagle, says the screen needs the internet, and it loads the URL again by itself on `online`, or with Pokušaj ponovo (#218). The device remembers the active player when a place opens and when the child switches player, and the map drops the pack of a place no longer in the content (`DropRemovedPlaces`). A link inside the app works the same way: when Next.js cannot fetch a page's RSC payload, it falls back to a browser navigation (we leave `experimental.useOffline` off), which the worker answers with the offline page, so there is no endless loading screen. The results a child makes offline wait in a queue in IndexedDB (`features/offline/model/offline-store.ts`, the only module that touches the database), each with its account and player. `OfflineSync`, mounted by `play/layout.tsx`, sends it when the learner area loads, on `online` and when the app comes back to the front (no Background Sync: Safari has none): one at a time, oldest first, with `?player_id=`, and only results of the account `/auth/me` names. Each answer decides by its error `code` (`sendQueue()` in `model/send-queue.ts`, as ADR 0010's table). After a failed try (no network, `403`, `5xx`) the next waits a minute. Once the server has taken any, the router refreshes. The device's data belongs to one account: sign-in and each `/play` load call `claimDevice()`, which deletes another account's queue and caches first. Sign-out sends the queue, then deletes it all (`sendQueueThenClear()`), and its dialog says how many results are still not saved. Account deletion deletes it without sending (`clearDeviceData()`). Switching player sends it first (`sendQueueNow()`). The cost is one `/auth/me` call per page view from a browser with a session cookie (none without one), shared by the header or layout and the page.

#### Reading the current user on the client

Client Components do not fetch the user. A Server Component reads it and passes `CurrentUser` (or the fields needed) down as props. It is serializable, with `createdAt` as an ISO string. There is no client-side user context (§4.1). After a mutation that changes who is signed in, the page must render again on the server: `SignInForm` calls `router.replace()` then `router.refresh()`, `SignOutButton` loads the home page afresh (see below), and `ResetPasswordForm`, whose reset revoked every session, loads the sign-in page afresh (§12). Layouts do not re-render on client navigation, so the header (in `(site)/layout.tsx`) changes only on a refresh or a full load.

#### Protecting a page

Protection has two layers, and a protected page needs both:

1. **Proxy (fast path).** `src/proxy.ts` (Next.js 16's name for middleware) sends a request without a session cookie to `/sign-in?next=<path and query>` with a `307`. Its decision is the pure function `signInRedirectFor()` in `src/features/auth/model/protected-routes.ts`, with unit tests. It only checks that the cookie is there, because the proxy cannot afford an API call per request, so a stale (expired or revoked) cookie gets through.
2. **The page (authoritative).** The page calls `getCurrentUser()` and redirects on `null`, using `signInHref()` so the destination is checked like every other `next`. Because the page streams (it has a `loading.tsx`), this redirect is not a `307`: the response is a `200` whose HTML carries a `<meta http-equiv="refresh">` to the sign-in page, and client-side navigations follow the redirect in the RSC payload.

To protect a new section:

1. Add its path to `PROTECTED_PATH_PREFIXES` in `src/features/auth/model/protected-routes.ts`. A prefix covers the path and everything under it (`/account`, `/account/email`), not lookalikes (`/accounting`). This list is the single source of truth.
2. Add the same path as `<path>/:path*` to `config.matcher` in `src/proxy.ts`. Next.js reads the matcher at build time, so it must be a literal. `proxy.test.ts` fails when it and the list disagree.
3. In each page, check the session itself. `src/app/(site)/account/page.tsx` is the reference (or, for a whole section, its layout; see below):

```tsx
import { redirect } from "next/navigation";

import { ACCOUNT_PATH, AccountOverview, signInHref } from "@/features/auth";
import { getCurrentUser } from "@/features/auth/server";

export default async function AccountPage() {
  const user = await getCurrentUser();

  if (user === null) {
    redirect(signInHref(ACCOUNT_PATH));
  }

  return <AccountOverview user={user} />;
}
```

4. Give the segment an `error.tsx` (with a retry) and a `loading.tsx` (§9), and its `<main>` the `id="main-content"` the skip link targets (§8).

##### Protecting a whole section from a layout

The learner area checks the session once, for everything under `/play`, in `src/app/(learner)/play/layout.tsx` rather than in each page:

- **One level below the group's layout.** An `error.tsx` never catches errors thrown by the layout of its own segment, and the root has no error boundary. With the check in `play/layout.tsx`, a failed lookup reaches `(learner)/error.tsx` and the wait shows `(learner)/loading.tsx` (a neutral skeleton, §9.2), both inside the learner chrome. `(learner)/layout.tsx` itself is chrome only and loads no data.
- **The requested path comes from the proxy.** A layout is not told its URL, so the proxy hands every request it lets through its path and query string in the `x-montelingo-path` request header (`REQUESTED_PATH_HEADER`, set with `withRequestedPath()` through `NextResponse.next({ request: { headers } })`). It always overwrites the header, so on the paths it runs for a client cannot set it, and it is sent upstream only, never to the browser. The layout passes it through `requestedPathWithin(PLAY_PATH, …)`, which accepts only a safe path inside `/play` and otherwise returns `/play`, then redirects to `signInHref()` of the result. It decides "inside" with `isPathWithin()` (`model/url-path.ts`), the same decoding check `isProtectedPath()` uses, so every path the proxy protects as part of `/play` (`/%70lay/kotor`, which the router reads as `/play/kotor`) returns there too. A stale cookie on `/play/kotor?step=2` returns there after signing in, like the proxy's own redirect.
- **Full loads only.** Layouts do not run again on client-side navigation between pages under them, so the layout is the gate when a learner page is loaded or refreshed, not on every navigation. The learner pages' data (#67, #68) comes from server adapters that send the session cookie, and they must treat a `401` as signed out, never as data. The map's loaders do: a `401` from any of their calls redirects to `signInHref()` of the loader's own screen (`redirectOnSignedOut()` in `features/map/errors.ts`), so a session that ends mid-visit returns there after signing in. A loader waits for all its calls to settle before deciding, so a `401` wins over any other failure (a signed-out visitor never learns whether a region exists), and otherwise the first failure in the order the calls are listed is thrown, however they race.

The proxy imports from `@/features/auth/edge`, never `@/features/auth`. It runs before every matched request, and the main entry would pull the API client and the forms into its bundle. `edge.ts` exports only pure functions and constants, so other features import auth's routes from it too (§1.4). `edge.test.ts` follows its imports and fails if any of them reaches `server-only`, `next/headers`, `react`, the auth barrel, `@/lib/api`, `@/lib/api-config`, `@/lib/browser-api`, or `@app/api-client`.

#### Signing out

`SignOutButton` calls `signOut()` from the browser. Its one prop, `appearance`, picks where it sits: `site` (the default), the site header's button, or `welcome`, the welcome screens' small link. Both say "Odjavi se" / "Sign out" in the interface language. The grown-ups area asks first: `SignOutConfirm` (#179) is its red "Odjavi se" row with the log-out icon, which opens a native modal `<dialog>` ("Odjaviti se iz Montelinga?", where the progress is saved, "Odjavi se" in coral and "Ostani prijavljen" in white). The focus starts on "Ostani prijavljen", the safe choice. Escape, the backdrop or "Ostani prijavljen" closes it and puts the focus back on the row. While signing out both buttons are held and the dialog stays open, even when Chrome closes it on a second Escape, so a failure is shown in it. Both use `useSignOut` and `PendingLabel`, which keeps a button as wide as its longer label. The home page passes `SignOutButton` to `HomeScreen` as a slot, and the grown-ups page passes `SignOutConfirm` to `GrownUpsArea`, since other features may not import auth's components. A session that has already expired (`401`) counts as signed out. On success it loads the home page as a new document with `location.replace("/")` (`replaceDocument()` in `src/lib/navigation.ts`) rather than `router.replace()` and `router.refresh()`:

- it drops all of the signed-in user's client state, including the router cache, which would otherwise serve protected pages on Back, and the replaced history entry keeps Back off the page the user signed out from;
- the button cannot be left stuck on "Signing out…" by a soft refresh that fails;
- focus starts over at the top of the new page, where the first Tab reaches "Skip to content", instead of falling to `<body>` when the button disappears.

Any other failure (`403`, `5xx`, network) leaves it unknown whether the session ended: the API may have revoked it and the response got lost. The button says so ("Odjava nije potvrđena. Pokušaj ponovo.", `auth.signOut.failed`, from `useSignOut()`) and stays put. A retry on a session that did end gets `401`, which succeeds. While the call is in flight the button is `aria-disabled` (still focusable) and ignores further clicks.

## 6. TypeScript

### 6.1 Compiler settings **(enforced)**

`apps/web/tsconfig.json` runs with `strict: true` plus `noUncheckedIndexedAccess`, `noImplicitOverride`, and `noFallthroughCasesInSwitch`. `pnpm typecheck:web` runs in CI.

### 6.2 Escape hatches **(enforced)**

| Rule                                                        | What it forbids                                                           |
| ----------------------------------------------------------- | ------------------------------------------------------------------------- |
| `@typescript-eslint/no-explicit-any`                        | `any` in annotations                                                      |
| `@typescript-eslint/no-unsafe-*` (recommended-type-checked) | using values typed `any` (assign, call, member access, return)            |
| `@typescript-eslint/ban-ts-comment`                         | `@ts-ignore`, `@ts-nocheck`, and `@ts-expect-error` without a description |
| `@typescript-eslint/no-non-null-assertion`                  | `value!`                                                                  |
| `@typescript-eslint/consistent-type-assertions`             | `{ ... } as Foo` object-literal assertions and `<Foo>x` syntax            |
| `reportUnusedDisableDirectives`                             | stale `eslint-disable` comments                                           |

When an escape hatch is genuinely required, suppress one line with an explanation after `--`:

```ts
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- third-party typings for audio-lib declare `any` for callbacks
```

```ts
// @ts-expect-error -- audio-lib@2 types omit `playbackRate`; remove after upgrading to audio-lib@3
player.playbackRate = 0.75;
```

A suppression without a reason is rejected in review. Prefer these alternatives:

- `unknown` plus narrowing (`typeof`, `in`, `instanceof`, or a Zod `parse`) instead of `any`
- `satisfies` instead of `as` when you want checking without widening:

```ts
const levels = { a1: "Beginner", a2: "Elementary" } satisfies Record<
  string,
  string
>;
```

- an explicit `if (x === undefined) throw …` or early return instead of `x!`

`as` on values returned by `JSON.parse`, `response.json()`, or storage reads is an unsafe assertion. Validate the value with a schema instead (§5.2).

### 6.3 Types

- Prefer `type` aliases for props and domain shapes. Use `interface` only when declaration merging is needed.
- Use discriminated unions for states and actions (`{ status: "loading" } | { status: "ready"; lesson: Lesson }`) instead of optional-field bags.
- Mark data that should not be mutated as `readonly` / `ReadonlyArray`.

## 7. Naming, imports, and exports

### 7.1 Naming

| Thing                          | Convention                                                         | Example                                              |
| ------------------------------ | ------------------------------------------------------------------ | ---------------------------------------------------- |
| Component file and component   | `PascalCase.tsx`                                                   | `LessonCard.tsx` → `export function LessonCard`      |
| Hook file and hook             | `use-kebab-case.ts`, `useCamelCase`                                | `use-lesson-session.ts` → `useLessonSession`         |
| Other modules                  | `kebab-case.ts`                                                    | `lessons-api.ts`, `scoring.ts`                       |
| Tests                          | same name + `.test.ts(x)`                                          | `LessonCard.test.tsx`                                |
| Feature folders                | `kebab-case`, domain noun                                          | `features/lessons`, `features/word-review`           |
| Types                          | `PascalCase`                                                       | `Lesson`, `LessonCardProps`                          |
| Constants                      | `camelCase`, or `UPPER_SNAKE_CASE` for true module-level constants | `MAX_ATTEMPTS`                                       |
| Event-handler props / handlers | `onX` props, `handleX` functions                                   | `onStart`, `handleSubmit`                            |
| Booleans                       | `is`/`has`/`can`/`should` prefix                                   | `isCorrect`, `hasFinished`                           |
| Next.js special files          | framework names                                                    | `page.tsx`, `layout.tsx`, `loading.tsx`, `error.tsx` |

### 7.2 Imports **(partially enforced)**

- Use the `@/` alias (maps to `apps/web/src/`) for anything outside the current feature. Use relative imports inside a feature.
- Use `import type` for type-only imports (enforced by `consistent-type-imports`).
- Order imports in three groups separated by a blank line:

```ts
// 1. external packages and workspace packages
import { notFound } from "next/navigation";
import { ApiClientError } from "@app/api-client";

// 2. app-level absolute imports
import { Button } from "@/components/ui/Button";
import { LessonCard } from "@/features/lessons";

// 3. relative imports within the feature
import { scoreLesson } from "../model/scoring";
```

### 7.3 Exports

- Use **named exports** everywhere. Default exports are used only where Next.js requires them (`page`, `layout`, `loading`, `error`, `global-error`, `not-found`, `template`, `default`) and in config files (`next.config.ts`, `vitest.config.ts`, `tailwind.config.ts`).
- Each feature has one `index.ts` that re-exports its public API: the components routes compose, loaders/adapters routes call, and domain types other features need. Everything not exported from `index.ts` (or `server.ts`, below) is private to the feature.
- `src/proxy.ts` imports a feature through its `edge.ts`: pure functions and constants that are safe in the proxy and the browser, with no API client, React components, or `server-only` code. Add one only when the proxy or another feature needs something from the feature that its `index.ts` would bring in with heavier code (§5.4).
- `index.ts` must be safe to import from a Client Component. Anything that is server-only (it imports `server-only`, `next/headers`, or `@/lib/api`) is exported from the feature's `server.ts` instead, which starts with `import "server-only"`. Routes import it as `@/features/<name>/server`. Next.js fails the client build as soon as `server-only` is anywhere in a Client Component's import graph. Tree-shaking runs too late to remove it, so a single server-only re-export in `index.ts` would break every Client Component that imports the feature.
- `apps/web/package.json` declares `"sideEffects": ["*.css"]`, so the bundler drops whatever a Client Component does not use from a feature's `index.ts`. A button that imports only `signOut` from `@/features/auth` does not ship `zod` or the form schemas. As a result, a module must never rely on being imported for its side effects, except stylesheets and packages such as `server-only`. Because a re-export can be skipped, every module that is server-only starts with `import "server-only"` itself, not only the `server.ts` that re-exports it.
- Do not add `index.ts` barrels inside a feature's subfolders or in `components/ui`. Import primitives by file path.

```ts
// src/features/lessons/index.ts
export { LessonList } from "./components/LessonList";
export { LessonPlayer } from "./components/LessonPlayer";
export { getLesson, listLessons } from "./api/lessons-api";
export type { Lesson, LessonSummary } from "./model/lesson";
```

## 8. Styling

- Style with Tailwind utility classes in the component's `className`.
- `src/app/globals.css` holds only Tailwind directives, base element styles, and design tokens (CSS custom properties). Feature styles never go there.
- Design tokens (colors, spacing, radii beyond Tailwind defaults) are added to `tailwind.config.ts` `theme.extend`, not hard-coded as arbitrary values (`bg-[#1e40af]`) in components.
- Inline `style={{}}` is only for values computed at runtime (such as a progress bar width).
- Compose conditional classes with a `cn()` helper in `src/lib/cn.ts` rather than string concatenation.
- Shared primitives expose variants through props (`variant="primary"`), not by accepting arbitrary `className` overrides for their core look. `className` is accepted for layout (margin, width) only.
- Static accessibility rules (`alt` text, labelled controls, keyboard support for click handlers, valid ARIA) are enforced by `eslint-plugin-jsx-a11y` **(enforced)**. `vitest-axe` checks the rendered DOM (roles, accessible names, landmarks, ARIA) in component tests. It cannot check contrast, because jsdom does not apply styles, so contrast is checked in review.
- Every page's `<main>` has `id="main-content"`, the target of the root layout's "Skip to content" link. Route groups with a shared layout set it there (`(auth)/layout.tsx`, `account/layout.tsx`, and `LearnerShell` for `(learner)/layout.tsx`).
- Styling must not remove accessibility affordances: never `outline-none` without a visible `focus-visible:` replacement. The one exception is a heading or region that takes the focus only from code (`tabIndex={-1}`, so a screen reader announces it), which may drop its outline (`outline-none` or `focus:outline-none`): it is not a control, and the user never tabs to it (`ReadyScreen`, `WhoStep`, `ForgotPasswordForm`, `InvalidResetLink`, the lesson's "Bravo!"). Text must meet WCAG AA contrast.
- Pick state-dependent classes from a static map of full class names (`TileBadge`'s `TILE_STATE_STYLES`), never by building them from strings (`` `bg-kid-${color}` ``): Tailwind only generates classes it finds written out in the source.

### 8.1 Tokens

Every page sits on `kid-cream` (`globals.css`, #341), the colour the root layout's `themeColor` and the manifest also use, so the browser's toolbar matches the page. Cards on it are white. `ink`, `ink-muted`, `focus` and `action` are AA on cream.

`tailwind.config.ts` holds a small semantic set. Its header comment lists the text pairs that meet WCAG AA, so a new pairing is checked before it is used. The `kid-*` values live in `src/lib/kid-colors.ts`, with their own AA pairs, and the config imports them, so code that needs a colour outside CSS (the web app manifest, the root layout's `themeColor`) uses the same hex.

| Token                                                                                                                      | Use                                                                                               |
| -------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| `ink`, `ink-muted`, `surface`, `surface-muted`, `surface-sunken`                                                           | Text, card and page surfaces, skeleton blocks                                                     |
| `focus`, `action`, `action-hover`, `action-ink`                                                                            | Focus outlines; primary buttons and button-like links                                             |
| `art-<1…8>-bg`, `-pattern`, `-ink`                                                                                         | `PlaceholderArt` palettes                                                                         |
| `touch` (3rem), `touch-lg` (3.5rem)                                                                                        | Touch targets, as `size-`, `min-h-`, `min-w-`, and spacing                                        |
| `gutter`, `safe-t`, `safe-r`, `safe-b`, `safe-l`                                                                           | The learner gutter, and padding that is the gutter or the safe-area inset, whichever is larger    |
| `max-w-learner`, `rounded-tile`, `rounded-badge`, `aspect-tile`                                                            | The learner content width, card and badge radii, the card picture's shape                         |
| `grid-cols-tiles`, `grid-cols-words`                                                                                       | `CardGrid`'s columns, for tiles and for word cards (the column math is in a comment next to each) |
| `animate-wiggle`, `animate-locked-flash`                                                                                   | A locked card's answer to a tap, with and without motion                                          |
| `animate-nudge`, `animate-pop`                                                                                             | The lesson card's bounce after a tap on a locked game (#343); a found pair in Memory (#340)       |
| `kid-<ink, muted, cream, yellow, yellow-soft, coral, land, fog, line, green, sea>`, `kid-<sea-soft, pink, pink-soft, red>` | The map's chrome, from the designers' Figma palette (AA pairs listed in `src/lib/kid-colors.ts`)  |
| `shadow-raised-4`, `shadow-raised-6`, `rounded-kid-<sm…xl>`, `border-3`, `touch-xl`                                        | The chrome's hard ink shadow, rounded cards, thick edges, and big play button                     |

There are no custom font sizes. `cn()` uses a `tailwind-merge` configured with the custom names that could conflict with Tailwind's own (spacing, padding, radii, animations, aspect ratio, maximum width), so a later `p-4` still replaces `p-gutter`. Add a new non-colour token there too.

### 8.2 The learner area

The learner area (`src/app/(learner)/`, today `/play`) is tablet-first and full screen. The smallest supported device is the iPad mini 6, 744 × 1133 CSS px, in portrait and landscape.

- **No site header.** `(learner)/layout.tsx` renders `LearnerShell` (`src/features/learner`): a bar with a large Back and Home control (each `size-touch-lg`, 56 px), then the `<main>`. Home goes to the map (`/play`) and is `aria-current="page"` there. Back goes one level up the URL (a place to its region, a region to the map), not back through the browser history, and from the map leads out to `/`, where adults find their account.
- **Safe areas.** The layout exports `viewport = { viewportFit: "cover" }` (Next.js merges it with its default `width=device-width, initial-scale=1`; never limit zoom), so `env(safe-area-inset-*)` is non-zero on devices with a notch or rounded corners, and the shell pads itself with the `safe-*` padding tokens. The viewport meta tag follows client-side navigation in and out of the area.
- **Installing.** A family can add the app to a tablet's home screen (#186). `src/app/manifest.ts` serves `/manifest.webmanifest`: it starts on `/play`, standalone, with `kid-cream` as the splash and bar colour; without a session the proxy sends it to sign-in, which comes back to `/play`. The root layout sets `themeColor` (merged with the learner layout's `viewportFit`) and `appleWebApp`, so an iPad opens it without Safari's bar. The icons are the designers' guide eagle (`apps/web/scripts/guide-eagle.svg`, exported from Figma): rerun `python3 scripts/build_icons.py` (needs Inkscape) after a new export; never edit its PNGs. There is no service worker: the app needs the network.
- **Height and scrolling.** `<body>` is at least `100dvh` (`100vh` where `dvh` is unsupported) and a flex column; the shell and its `<main>` grow to fill it. Pages scroll vertically only.
- **Breakpoints.** Tailwind's `md` (768 px) is wider than the portrait tablet, so learner layouts do not rely on `md` for tablets; `CardGrid` sizes its columns from the container instead.
- **Screens.** `/play` is the whole map (`MapHome`) and `/play/<region>` the same map zoomed to a region (`RegionScreen`), both from `src/features/map` and both drawn by `MontenegroMap`, the illustrated SVG map (below). Locked regions and places stay on screen. Every open region and place is a real link, so Back, reload, and deep links work. Opening a locked region by URL redirects to `/play?notice=region-locked`, and a locked place to its region with `?notice=location-locked`; the screen shows the notice (`MAP_NOTICES`, known keys only, like the sign-in notice) in a calm, neutral `ScreenNotice` that a polite status region announces after mount. Once it has been announced, `UrlNotice` drops `?notice=` from the URL with `window.history.replaceState()`, which Next.js keeps in step with its router without fetching the page again, so the notice stays on screen but a reload does not show it again. It shows only when the URL had the notice as the screen appeared, so Back, which returns to the screen from the router's cache, does not show it either. An unknown region renders `(learner)/not-found.tsx`. On the map and a region's screen, only `locked` sends the learner back: when progress failed (`error`) or does not cover a place (`loading`), the screen still renders, since its places are unopenable and reveal nothing, and adds a "Pokušaj ponovo" that refreshes the route (`needsProgressRetry()`, `ProgressErrorNotice`, whose messages are the catalogs' `map.progressError`). The notice stays mounted across the refresh, so a retry that finishes with progress still missing says "Još se nije učitalo. Pokušaj ponovo za trenutak." (`map.progressError.stillNotLoaded`), shown and announced anew each time. A place shows its words, so its gate is stricter: only the server opens a place (ADR 0005), and it renders only when the place and its region are both open (`available`, `in-progress`, `completed`, or `active`, `isOpenState()`). A state that is not known (`loading` or `error`) sends the learner to the region without a notice, since its screen already says progress did not load and offers the retry. The rules live in pure functions in `model/screens.ts` (`lockedRegionRedirect()` and `closedLocationRedirect()`), applied by the server-only loaders: `loadRegionMap()` redirects a locked region itself, and the place gate `assertLocationOpen()` (`@/features/map/server`), which the place page (#68) calls before rendering, redirects a place that is not open. The two map screens' loaders, `loadMap()` and `loadRegionMap()`, read every region with its places and join them with progress (`toMapData()` in `model/map-view.ts`: each place's state, its number in its region, the one next place, and each region's completed count).
- **The SVG map.** The art is the designers' Figma export (`docs/product/map-contract.md`), split by `apps/web/scripts/build_map.py` into cached images in `public/maps/` (the whole map, each region's fog, decorations, and buildings) and a generated `model/map-geometry.ts` (each place's dot, which is also its name's centre zoomed in, and its badge, name pill, and card: its building, name and badge together; each region's outline, name point, and frame; the country's frame; and the box of the base art, whose muted surroundings go on past the export's edges). The geometry also lists each map file's SHA-256 (its first 12 hex digits), and the app asks for every file through `mapArtUrl()` as `/maps/<file>?v=<hash>`: a redrawn file gets a new URL, so a browser never shows an old one after a deploy, and `next.config.ts` lets it keep a versioned file for a year (`immutable`), like a word image; a URL without `?v=` is checked again after an hour. Rerun the script on a new export (`uv run --no-project --with shapely python scripts/build_map.py <export.svg>`); never edit its output. `MontenegroMap` draws, over the images, everything that changes with state or language, in Montenegrin and in Fredoka (`src/lib/fonts.ts`). Fredoka's files are in the repository, so the build never fetches from Google Fonts, with Č č Ć ć Đ đ Ś ś Ź ź added, which Fredoka lacks: rebuild them with `uv run --no-project --with "fonttools[woff]" python scripts/build_font.py <Fredoka[wdth,wght].ttf>`. It has two levels. The whole map shows each region's name on the region (its outline is the link) and a dot for each place of an open region; a locked region shows only its fog and its name with a lock. A region's screen zooms to the region (`mapViewBox()`) and shows each place's name on the town's real spot, with its building standing on it and, for a closed place, a lock badge centred under the name, on the pill's lower edge (open and finished places have none, #409), grouped as "Mjesta". Nothing scrolls: `MapScreen` lays the chrome out in a grid, the map fits the country or region (`mapViewBox()`) whole into the space the chrome leaves free, and the rest of the art spills past it under the chrome to the screen's edges, on a screen of any shape. A closed region or place stays focusable (`aria-disabled`, no `href`) and answers a tap or Enter with a message in a polite status region (#373, the catalogs' `map.lockedRoad`): "Put za Kotor još nije otvoren." The name is a `<Word>`, in Montenegrin's accusative where it differs, an ICU `select` on the content id in `me.json`; English keeps the name as it is. A tap on an open place opens its level card, not the place.
- **The map's chrome** (Figma "Top bar", "Side panel", "Bottom nav", "M2 · Level card"), framed by `MapScreen`: `MapTopBar` (Back: out of the area from the whole map, to the whole map from a region; the current region's progress pill (`currentRegion()`); star and heart counters, the server's totals from `counts` in `GET /progress` (ADR 0009), a dash named "nije učitano" when progress failed; `SoundToggle`, the sound button, `aria-pressed` while sound is on: one switch for the device, kept in `localStorage` by `src/lib/sound-setting.ts` (#397)), `MapSidePanel` from 1024px wide (the explorer, every region with its progress or the region that opens it, and the `NextStopCard`), and the room for `MapBottomNav` (Map, Words, Prizes, Me, each a link, the current one on the yellow chip with `aria-current="page"`), docked on phones and portrait tablets with the next stop above it (left out on a short screen, `short:`, so the map has room), floating from 1024px. The nav itself is not the screen's: `TabBar`, in `(learner)/layout.tsx`, draws it over every tab screen (the map, a region's map, Riječi, Nagrade and Ja, `tabFor()` in `model/tabs.ts`, from the URL), so it stays on screen, the same element, from one tab to the next and while the next one's skeleton shows. Each tab screen leaves it `BottomNavRoom`, built from the same box and tab height as the bar, so the bar sits on it exactly; the side panel scrolls on its own on a short window. `MapScreen` sets `data-map-screen`, which hides `LearnerShell`'s own Back and Home bar there (`:has()`), since the top bar and the Map tab replace it; the place screen keeps it. `LevelCard` is the place's card, opened as `?place=<id>` on its region's URL (`levelCardHref()`), so Back closes it and a link opens it. On its own region's page it opens and closes through the History API (`level-card-navigation.ts`: `openLevelCard()` and `closeLevelCard()`; `LevelCardLink`), which `useSearchParams()` follows, not the router: the card needs nothing from the server, and a `router.push()` to the same page with only a new query hangs in production on Next.js 15.5 until some other update. Closing a card opened on the page goes back to the entry it was opened from, so one Back then leaves the page; closing one opened by a link drops only `?place=`. The card is a native modal `<dialog>` (Escape, the close button, or a tap on the backdrop close it), a bottom sheet below 1024px and a centred card above, with the place's number and region, a picture cut from the map art (left out on a short screen), its stars (none earned yet), and "Kreni!", which opens the place. Its text on coral is ink, not Figma's white, which fails AA there. The chrome's icons are the designers' SVGs in `public/learner/`, drawn by `ChromeIcon`.
- **The Prizes screen.** `/play/prizes` (`PrizesScreen`, Figma "My prizes", #163) shows "Moje nagrade" with the star `Counter`, then every region in content order. An open region is a white card with its stars out of 3 per place and one round sticker per place, in content order, spread evenly across the card in lines of at most 10 that wrap: earned (the place is `completed`) in colour, otherwise faded with the lock. A locked region (`locked`) is a muted `kid-fog` card with only its name and "N naljepnica se krije u oblacima" (its `locationCount`, the catalogs' `map.prizes.hidden`, an ICU plural). `loadPrizes()` reads the same calls as the map and `toPrizesData()` (`model/prizes.ts`) joins them; when progress fails every region shows open with nothing earned, plus the map's retry. Stars are props, 0 until the API sends them. A sticker is the place's building on a golden sunburst (`PlaceStickerArt`, `PlaceSticker.tsx`, the art the Bravo screen shows too); a place the map has no building for gets `PlaceholderArt`. The screen sets `data-map-screen`, so `LearnerShell`'s bar is dropped, and the bottom nav docks and floats as on the map.
- **The Ja screen.** `/play/me` (`MeScreen`, Figma 27:61076, #176) is the Me tab: the child's buddy in a big gold ring, their name as the `h1` and their title (the catalogs' `profile.explorer.bands` for `Explorer.ageBand`, "Istraživač · 5–6 godina"), or before the profile is set up the placeholder explorer (`PLACEHOLDER_EXPLORER`, no title). Then four tiles, two across on a phone and four from the `sm` width, each a group named like a `Counter` ("Riječi: 40"): stars (`kid-yellow`), hearts (`kid-coral` on `kid-fog`, until Figma has the tile), words learned (`kid-sea`) and stickers (`kid-pink`), all from `counts` in `GET /progress` (#175; `Progress.counts`), which the server counts, never the browser (ADR 0005). Then the rows, each with an icon chip and a chevron (`MeRowContent`): "Promijeni igrača" (Switch player, the switch icon on `kid-sea-soft`, #184), a link shown only when the account has two players or more (`canSwitchPlayer()`), then "Za roditelje", with the lock: a button (`GrownUpsGateButton`, `aria-haspopup="dialog"`) that opens the grown-ups gate over the screen, and once it is passed, `/play/me/grown-ups` (`GROWN_UPS_PATH`). `loadMe()` reads progress, the profile and the players (`getPlayers()`, `@/features/profile/server`), and `toMeData()` (`model/me.ts`) joins them. When the players fail, the screen leaves Switch player out and offers no retry for it. When progress or the profile fails, the screen shows `ProgressErrorNotice` with what did not load (`what="page"`), and counts it does not know show a dash and are named "nije učitano", never a wrong 0. It is the Prizes screen's frame: the cream page, a centred column (`max-w-tab`) with a 16px gutter on a phone, `data-map-screen`, and the bottom nav docked or floating.
- **Switch player.** `/play/me/players` (`PlayersScreen` in `src/features/profile`, Figma TB2 "Who's playing?", #184) is "Ko igra?": a white card per player (ADR 0007: a player is a learning profile), oldest first, with the buddy and the name, or the placeholder explorer's for a player whose setup is not finished; the active one is on `kid-yellow-soft` and says "sada igra". It is not behind the grown-ups gate: in Figma, Switch player goes straight to the picker, and the gate is a speed bump, not security (#174). It is full screen on the `kid-sea-soft` page (`data-full-screen`), with its own Back to the Ja tab. `loadPlayers()` reads `GET /players`; a `401` goes to sign in, back to the picker, and a failure throws to the error boundary, since there is nothing to pick without the list. Choosing a card calls `POST /players/{id}/select` from the browser (`useSwitchPlayer()`), then loads `/play` as a new document (`replaceDocument()`), as signing out does: every screen in the router's cache was the other child's. A player not set up yet lands on the profile setup from there, like a new account. While the choice is sent the cards are `aria-disabled` and ignore taps. A `401` goes to sign in, back to the picker; any other failure keeps the child on the picker with "Promjena nije uspjela. Pokušaj ponovo." in a polite status region, and choosing again is the retry. Adding a player is the grown-ups area's (#183, see below), so the picker has no Add card. Stars per player wait for the stars API.
- **The grown-ups gate.** Before the grown-ups area opens, `GateDialog` (`src/features/grown-ups`, Figma screen 2 of #174, #177) asks the grown-up to press and hold the digit written out in words: "Pritisni i drži broj **devet**", with the "Samo za roditelje" chip, the round close button and the hint "Brojevi napisani slovima čuvaju podešavanja od malih ruku.". A child who cannot read yet cannot pass it. It is a speed bump, not security: the session already decides who may see the page. It shows four different digits from 1 to 9 in random order, one of them the target, drawn anew each time the dialog opens. Holding the target for 1.5 s (`HOLD_MS`) fills a ring around it and shows "Držiš… samo nastavi" in a polite live region; letting go early empties it. A wrong digit shakes the digits (`motion-safe:animate-wiggle`, so nothing moves with reduced motion), then a new puzzle comes, announced as "Pokušaj ponovo. Pritisni i drži broj osam."; there is no counter and no lockout. Space or Enter held on a digit works like a held finger (a held key's repeats are ignored), and only the held digit lets go, so the blur of the digit the focus leaves never stops a new hold. The rules (draw, check, hold timing) are pure functions in `model/gate.ts`, drawing from an injected `Random` (`src/lib/random.ts`, shared with the games). It is a native modal `<dialog>`, like the level card: it takes the focus and keeps it, and Escape or the close button closes it, which puts the focus back on the Ja screen's row. `/play/me/grown-ups` wraps its content in `GrownUpsGate`, which shows the gate first on every load, a reload or a pasted URL included, renders the content only once it is passed, and on closing replaces the page with `/play/me`, so Back does not reopen it. Passing the gate over the Ja screen lets the next grown-ups page in once without asking again (`gate-entry.ts`): a flag in the module's memory, granted only in the browser and used up when the page mounts. Nothing goes into storage.
- **The grown-ups area.** Behind the gate, `/play/me/grown-ups` shows `GrownUpsArea` (Figma "Me3 · Grown-ups area", screen 3 of #174, #178): the round Back to `/play/me` and the title "Za roditelje", with no bottom nav. The progress card has the child's buddy, "Napredak: {name}", one row per region in content order, its name, "completed places / all places" ("2/6", a group named "Obala: 2 od 6 mjesta") and a green bar, and the counts from `GET /progress` with the Montenegrin plurals ("1 naučena riječ", "2 naučene riječi", "5 naučenih riječi"; `countsText()`). `loadGrownUps()` reads the regions, their places, progress, the profile and the players, and `toGrownUpsData()` (`model/grown-ups.ts`) joins them with `joinProgress()`: a place counts once it is `completed`. Between the progress and the account is the profile feature's `PlayersCard` (Figma Me3 "Players", #183), passed in as a slot (`playersCard`): "Igrači", each player's buddy and name, oldest first (the placeholder explorer's for one not set up yet), then a dashed "Dodaj" circle (a button named "Dodaj igrača") while the account has fewer than four players (`canAddPlayer()`, ADR 0007). When the players fail it is left out, with no retry, as Switch player is on Ja. Dodaj opens `AddPlayer`: the setup steps (`SetupSteps`, shared with `ProfileSetup` through `useSetup()`) in a modal `<dialog>` that fills the screen, so the area, and the gate it passed, stay behind it. Back on the first step or Escape closes it. Next on the last step sends `POST /players`, which adds an empty player and makes them active, then `PUT /profile`; a retry after a failed save sends only `PUT /profile` again. Once anything was sent, closing it refreshes the page's data (`router.refresh()`, which also clears the router's cache, since every cached screen was the other child's), and the focus goes to the card's heading; otherwise back to Dodaj. The account card has the account's email (`getCurrentUser()`, `auth/me`) and auth's `SignOutConfirm`, passed in as a slot, which asks before it signs out (#179; see Signing out). Under the cards is the privacy policy link (#255). There is no "This week" line (no play time is recorded yet) and no Settings card (later). When progress or the profile fails, it shows `ProgressErrorNotice`, the rows say "–/6" and are named "nije učitano", and the counts are left out. A centred column as wide as Figma's tablet one (`max-w-3xl`) with a 16px gutter on a phone, and `data-map-screen`. Its skeleton is `GrownUpsAreaSkeleton`.
- **The place screen.** `/play/<region>/<location>` is a place (`LocationScreen`; towns and natural places look the same), rendered only after `assertLocationOpen()` lets it through. It is a section named by the place's `h1`, then a line naming its region ("Regija: Centralna Crna Gora", "In Centralna Crna Gora" in English, the name a touch-sized link to `regionPath(location.regionId)`), then a list named "Poglavlja" with a `ChapterCard` per chapter, in a grid of two columns from the `sm` width. A card is one link to the chapter's screen (`chapterPath()`): its first three pictures (decorative, or placeholder art without an initial), its title as an `h2`, its word count, and a badge with how far the child got, from `chapterSteps()` (the lesson and each game is a step): "Počni ovdje", "1 od 3 urađeno" or "Sve urađeno" (`map.chapterBadge`), and no badge when progress has no state for it. The words and games are not on this screen. The chapters come in recording order (`position`), and each chapter's words too (`number`): `toLocationDetail()` sorts them where the API response becomes a `LocationDetail`, so no screen relies on the API's order. A `WordCard` is a non-interactive `<figure>`: the picture (a plain `<img alt="">` from `image_url`, or `PlaceholderArt` keyed on the recording number while it is `null`, as it always is in phase 1) and the word as the caption. The figure is named by its caption (`aria-labelledby`), the one source of the name: the word, then a word's `note` in a `sr-only` part ("zvijezda, morska zvijezda"), so the note is heard but never in the visible label. Tests match such a name with any space around the comma, since name computations differ there. Montenegrin content carries `lang="sr-Latn-ME"` (`CONTENT_LANG`) on the element that shows it: the place's name (its `h1`) and the word cards with their notes. The region's name and the chapter titles are in the interface language (#324), unmarked. The page uses a plain `<img>`, not `next/image`, which needs every image host in `remotePatterns`; there is no media host until phase 2. Back still goes up the URL, and that is always the place's own region: the API looks regions and places up by their exact ids (lowercase slugs), and the gate renders the not-found page for a place whose `regionId` is not the URL's region.
- **The chapter screen.** `/play/<region>/<location>/<chapter>` is a chapter (`ChapterScreen`), rendered only after `loadChapterScreen()` runs the place's gate, with `notFound()` for a chapter the place does not have. It is a section named by its `h1`, the chapter's title, then a line naming its place ("Mjesto: Budva", a link back to it; `ScreenHeader`, shared with the place screen), then the games area, then a "Riječi" `h2` with the chapter's `WordCard`s in a `CardGrid` named by it.
- **The games area.** `GamesArea` is the one place where a chapter's lesson and games go: a `<section>` named by its "Igre" `h2`. Its props are `GamesAreaProps = { location: Pick<LocationDetail, "id" | "regionId">; chapter: WithChapterState<Chapter> }`: plain data, so it can become a Client Component by changing `GamesArea` alone. The chapter carries its `chapterState` from `GET /progress` (`toLocationScreen()` joins them with `joinChapterStates()`; `null` when progress has none). It is a list named "<title>: lekcija i igre" of `ActivityCard`s, three across from the `sm` width: the lesson, "Počni ovdje" or "Urađeno" once seen, then a card per game in the server's order, in the server's state (`locked`: lock icon and "Prvo pogledaj lekciju"; `available`: "Spremno za igru"; `completed`: a star), all in the catalogs' `map.gameStates` and `map.lessonStates`, with the names in `activities`. Each card has its own picture, and shows its state as a badge with an icon and words (`TileBadge`). The frontend never decides a lock (ADR 0006): for a chapter progress has no state for, the lesson still opens ("Pogledaj", since it is never locked) and the area says its games did not load, with nothing that looks locked or open. The lesson's card links to its lesson, and a game's to its game once the server has opened it (`available` or `completed`); a locked game's card is flat, dashed, plain text. The lock message is `map.gameStates.locked`; the locked game's own screen says the catalogs' `games.unavailable.locked`. It stays inside the feature, like `ActivityCard` and `WordCard`, since only `ChapterScreen` renders it.
- **The lesson.** `LessonCards` (`src/features/lessons`) is a chapter's lesson (ADR 0006): it takes the chapter's words and does no fetching. One card at a time fills the space, two per word (#350): the word's picture alone (the placeholder art without its initial when there is none), then the word alone, lowercase, in Fredoka. The next word's picture is preloaded while the word before it is on screen, on its picture card and on its word card. The lesson waits on word 1's picture until a grown-up presses **Počni**, then plays itself: a `tick` each `CARD_MS` (1 s, a `setInterval` started again at every play, so each card gets its whole second) turns the card. One button under the card is **Počni**, then **Pauza** while it plays and **Nastavi** while it is paused (WCAG 2.2.2: moving content can be stopped); a held Enter on it presses once. The lesson pauses when the page is hidden (`visibilitychange`). There are no arrows, swipe, tap on the card or arrow keys. A picture card plays its word's recording (`audioUrl`, #397, #406) while the lesson plays and the sound is on, so the child hears the word while looking at the thing it names; the word card is silent. `useWordSound` keeps one `<audio>` element for the lesson, loads the next word's recording on the word card before its picture (Počni's unlock loads the first), and unlocks it on the first press of Počni, Nastavi or "Pogledaj ponovo", since iOS plays sound only for an element that played during a tap. On a picture card that press starts the picture's word itself, unmuted (`unlock(url, { heard: true })`), and the card's `play` goes on with that playback instead of calling `play()` again. On iOS a recording that is already loaded (any lesson after the first in a visit, once a tap has let Safari load audio) and is started muted and then unmuted, or played twice in a row, ends at once at 0:00, unheard. The games unlock muted, since their taps must stay silent. A recording longer than the card's second holds the card until it ends, for at most `SOUND_GRACE_TICKS` (1) more tick, and the interval then starts again so the next card gets its whole second. A recording not yet heard when the card's second is up (on a phone the first word's file loads only on Počni, since iOS loads nothing before a tap) holds the card until it starts, for at most `SOUND_START_TICKS` (4) more ticks, and the interval then starts again so the picture gets its whole second with its word; past that, or if the file fails, the lesson goes on in silence. `useWordSound`'s `play` takes an `onStart`, called on the element's `playing` event, for this. Pauza stops the recording, and Nastavi plays it again from the start. `SoundToggle` ("Zvuk") sits beside the play button. Component tests fake `setInterval`, `clearInterval` and `Date` only, never `setTimeout`, which Testing Library and user-event need. They stub `HTMLMediaElement`'s `play` and `pause`, which jsdom lacks (`stubAudio`, which fires `playing` at once, or only on `started()` with `startsLate`). A visually hidden status line announces each card as text, the word and its place, "šorc, 2 od 10" on both of its cards, and a picture's accessible name is its word. Under the card, a row of dots, one per word (hidden from screen readers), shows the current word on both of its cards, beside the grown-up's hint "Pročitajte djetetu svaku riječ naglas." The tick after the last card ends the lesson with the "Bravo!" screen (an `h2`, focused on arrival, so the page needs its own `h1`): "Pogledaj ponovo" plays again at once from word 1's picture with the focus on Pauza, and "Nazad na mjesto" links to the `placeHref` prop. Its buttons ignore presses for `SETTLE_DELAY_MS` (600 ms, `useSettled` in `src/lib/use-settled.ts`), so a tap meant for the lesson presses neither. `onFinished` is called once per visit, when the lesson _reaches_ the last card, the last word (ADR 0006), not on "Bravo!": a child who stops there has still seen the lesson. Recording is idempotent, so a new visit calls it again. The reducer (`model/lesson.ts`) takes the number of words as an argument rather than storing it. The lesson fits 1194 × 834, 834 × 1194 and the iPad mini without scrolling.
- **The lesson and game routes.** `/play/<region>/<location>/<chapter>/lesson` shows `ChapterLesson` (`LessonCards` that saves itself), and `/play/<region>/<location>/<chapter>/memory` and `/match` show `ChapterGame` with their `gameId` (`MemoryGame` or `MatchGame`, saving themselves), each with the chapter's words and the place's screen as `placeHref` (paths from `lessonPath()` and `gamePath()` in the map's `model/paths.ts`). Their loaders, `loadLessonScreen()` and `loadGameScreen()` (`@/features/map/server`), run the place's gate first, so a closed place redirects as the place's own page does, then call `notFound()` for a chapter the place does not have, and `loadGameScreen()` for a game the chapter's state does not list. Every game id has a route folder, and a test in `model/paths.test.ts` fails when a new id has none. `loadGameScreen()` also returns the game's state as the server sent it and the child's name, for "Bravo, Mia!". Only the server opens a game (ADR 0006): a game it sent as `locked`, opened by URL, shows `GameUnavailable` (`src/features/games`) with the lock message, the same words as its card, and a link to the lesson, never the game; one it sent no state for says it did not load; and an open game whose chapter cannot deal it says its pictures are coming, rather than show an empty screen: memory needs `MIN_PAIRS` distinct pictures (`canDealMemoryGame()`), and match one picture and three words that read differently (`canDealMatchGame()`). While the lesson or the game is on screen, the page's `h1` ("Lekcija: Kod kuće", `games.pageTitle`, the chapter's title in the interface language) is for screen readers only, so the lesson and the game keep the whole screen; their "Bravo!" is the `h2`. Back goes up the URL as everywhere in the learner area, so from a lesson or a game it goes to the chapter's screen, while "Nazad na mjesto" on "Bravo!" goes to the place. The chapter segment's `loading.tsx` shows `LearnerPageSkeleton`, not the place's skeleton from the level above.
- **Saving results** (#136). `ChapterLesson` and `ChapterGame` pass `useSaveResult()` (`@/features/map`, which owns the progress API) to the lesson's `onFinished` and the game's `onCompleted`, so `LessonCards`, `MemoryGame` and `MatchGame` still do no fetching. It calls `progress_complete_lesson` or `progress_complete_game` from the browser (`api/progress-browser-api.ts`, through the same-origin proxy, like every mutation), once a visit. Once it is saved and the child leaves the screen, it calls `router.refresh()`, which also drops the router's cache, so the place's screen should show the new state, by "Nazad na mjesto" or by Back, with no full reload. A child who left while it was saving gets the refresh as soon as it saves. It waits for the child to leave because Back can land while a refresh started on the lesson or game screen is still running. Then Back shows the place from the router's cache, from before the save. Known bug (#225): the place's screen ignores that refresh. Until #225 is fixed, the new state shows only when the link's navigation fetches the place, which is the first visit back by "Nazad na mjesto". Back, or the link to a place already visited, can show the state from before; `chapter-results.spec.ts` keeps that check as `test.fixme`. The chapter's screen has the same bug: the browser's Back, or Back to it after a second save in one visit, can show the state from before. A failure keeps the child on the "Bravo!" screen, which shows `SaveNotice` in its `saveNotice` slot: a calm "Ovo još nije sačuvano." with "Pokušaj ponovo", announced by a polite status region, then "Sačuvano!" once a retry saves. The slot holds `ResultNotice`, which also shows `HeartNotice`, "+1 srce" with the heart, when the save answers `heart_earned: true` (a replay under the daily cap, ADR 0009); nothing is said when it is `false`. A heart counts once a visit, since the save does. Recording is idempotent (ADR 0006), so a retry is always safe. A `409` (`chapter_locked`, `game_locked`) means the server will not record it here, so the child goes back to the place's screen with `router.replace()`, whose gate sends them on if the place is closed; a `401` goes to sign in, returning to the place. Neither redirect happens once the child has left the screen. The game that finishes its place (`finishesPlace` from `loadGameScreen()`, #371) gives its sticker once its result is saved, not before: `ChapterGame` passes `BravoScreen` a `reward` (the page's `location`, with `STARS_PER_PLACE`), shown as the "Nova naljepnica" card with the place's `PlaceStickerArt`, its name and "+3 zvjezdice", with "Otvorio se put!" leading to the map. A replay, practice and an offline game give none.
- **Cards.** The learner's cards are drawn in the `kid-*` palette, with a 3 px ink edge and a raised shadow. `TileBadge` is a card's state badge (four states, each with an icon and a label as well as a colour), `CardGrid` lays out 3 to 10 cards without sideways scrolling (`columns="tiles"`, the default, or the smaller `columns="words"`; named by `label`, or by a heading on screen with `labelledBy`), and `PlaceholderArt` draws a stand-in picture from an ID. All three are in `src/components/ui/` and take their copy from props, so the features that use them (#65, #67, #68) supply the words.

```tsx
<button
  type="button"
  className={cn(
    "rounded-lg px-4 py-2 font-semibold focus-visible:outline focus-visible:outline-2",
    isCorrect ? "bg-emerald-600 text-white" : "bg-slate-100 text-slate-900",
  )}
>
```

## 9. Errors and loading states

### 9.1 Error boundaries

| Failure                                                     | Handled by                                                                                                                                     |
| ----------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| Resource does not exist                                     | Adapter returns `null` → page calls `notFound()` → nearest `not-found.tsx` (the map adapters call `notFound()` through `errors.ts` themselves) |
| Unexpected error while rendering a route                    | Nearest `error.tsx` in the route segment                                                                                                       |
| Error in the root layout                                    | `src/app/global-error.tsx`                                                                                                                     |
| Expected, recoverable user error (wrong answer, validation) | Handled in the feature as state. Not thrown                                                                                                    |
| Failed mutation from a client component                     | Caught in the feature hook, exposed as `{ status: "error", message }`                                                                          |

Every route segment that fetches data has an `error.tsx` (or inherits one from its parent). The learner area's boundaries sit in the route group, inside its chrome: `(learner)/error.tsx` (a calm "This page didn’t open." that puts the problem on our side, never on the learner or their device, with a large "Try again"), `(learner)/loading.tsx` (§9.2), and `(learner)/not-found.tsx` (for `notFound()` inside the area, with a link back to the map). The way in has its own, inside the welcome frame and in Montenegrin: `(welcome)/error.tsx` and `(welcome)/loading.tsx` (the home panel's skeleton; sign-in and sign-up have their forms' skeletons). A URL that matches no route at all gets the root `not-found.tsx`, with the site header. Error boundaries show a human message and a retry action. They never show `error.message` from the server verbatim:

```tsx
// src/app/lessons/[lessonId]/error.tsx
"use client";

import { Button } from "@/components/ui/Button";

type ErrorPageProps = {
  error: Error & { digest?: string };
  reset: () => void;
};

export default function LessonError({ reset }: ErrorPageProps) {
  return (
    <div role="alert">
      <h1>We couldn’t load this lesson.</h1>
      <Button onClick={reset}>Try again</Button>
    </div>
  );
}
```

`ApiClientError.error.code` (from the shared error envelope) is mapped to user-facing copy in the feature's `errors.ts`. Components switch on `code`, never on `message`. `ApiClientError.headers` holds the error response's headers, for protocol details such as `Retry-After`; read it with `parseRetryAfter()` from `src/lib/retry-after.ts`. When `fetch` itself fails (the API or network is unreachable), the client throws `ApiNetworkError` instead, with the original error as `cause`. Any other error, such as a `TypeError` while mapping a response, is a bug and is not reported to the user as a connection problem. An abort is rethrown unchanged. `src/features/auth/errors.ts` is the reference: `toAuthFormError()` returns a serializable `{ code, formError, fieldErrors, retryAfterSeconds, requestId }`, and the API's `validation_error` details become field errors written in our own copy, never the API's `message`.

### 9.2 Loading states

- Each data-fetching route segment has a `loading.tsx` that renders a skeleton with the same layout as the loaded page, to avoid layout shift. `play/loading.tsx` and `play/[regionId]/loading.tsx` mirror the map (`MapHomeSkeleton` and `RegionScreenSkeleton`, both `MapScreenSkeleton`): the sea over the whole screen, with a block where the top bar will be (the bottom nav is `TabBar`'s, over it); it sets `data-map-screen` like the map, so the learner bar does not flash while the map loads. `play/prizes/loading.tsx` mirrors the Prizes screen (`PrizesScreenSkeleton`): the cream page with blocks for the title, the counter and the region cards, also with `data-map-screen`, `play/me/loading.tsx` mirrors the Ja screen (`MeScreenSkeleton`) the same way, and `play/me/grown-ups/loading.tsx` the grown-ups area (`GrownUpsAreaSkeleton`). `play/me/players/loading.tsx` mirrors the picker (`PlayersScreenSkeleton`): the sky page with blocks for Back, the heading and two cards, with `data-full-screen`; `(learner)/loading.tsx` shows it too during a full load's session check (`learnerSkeletonFor()`), since by its depth the path would otherwise look like a place. `play/[regionId]/[locationId]/loading.tsx` mirrors a place (`LocationScreenSkeleton`): the heading and the region link's touch-sized line, then two blocks the size of a `ChapterCard` in the same grid. The chapter segment (a chapter, its lesson and its games) shows the neutral `LearnerPageSkeleton`. The skeletons share pieces in `src/components/ui/`: `SkeletonScreen` (the frame: `aria-busy`, a `sr-only` `role="status"` with `common.loading` ("Učitavam…"), and the screens' column), `SkeletonTextLine` (a bar one line of the text it stands in for tall), `SkeletonCard` (a picture card's edge and picture ratio, around the card's own text area), and `CardGridSkeleton` (exported from `CardGrid.tsx`, which keeps the grid, gap, column, and item classes to itself, so a skeleton's blocks fall where the cards will). Those three blocks are each `aria-hidden` themselves, so a skeleton's layout wrappers around them are not; a block a skeleton draws itself, such as a chapter card's, is `aria-hidden` too, so screen readers hear only the status.
- `(learner)/loading.tsx` is the exception: it covers the session check in `play/layout.tsx`, before any page's own `loading.tsx` can show, so it is the neutral `LearnerPageSkeleton` (a heading and a body, in `SkeletonScreen` with a `SkeletonTextLine`) rather than any one page's shape. A page-shaped skeleton there would flash on every page in the area.
- A skeleton shows only for a screen the router has not got yet. The router keeps every page it has shown for 5 minutes (`experimental.staleTimes.dynamic` in `next.config.ts`; Next's default for a dynamic page is 0), so going back to a screen, by a tab, a link or Back, shows it at once. On a first visit to a tab, only its content shows a skeleton: the bottom nav stays (`TabBar`), and its links prefetch up to each screen's `loading.tsx`, Next's default, so the skeleton shows at once. Nothing in the cache outlives a change that shows elsewhere: saving a result (`useSaveResult()`) and adding a player refresh the router, which drops its cache, and switching players and signing out load a new document. Anything new that changes what another screen shows must do the same.
- Skeletons are plain `aria-hidden` blocks, never disabled copies of the real controls: a skeleton of cards would put focusable cards in the tab order.
- Wrap independently slow sections in `<Suspense fallback={<XSkeleton />}>` so the rest of the page can stream.
- Skeletons live in the feature next to the component they stand in for (`LessonListSkeleton.tsx`).
- Loading UI is announced to assistive technology: the region uses `aria-busy="true"`, or a visually hidden status element with `role="status"`.
- Client-side pending states (submitting an answer) disable the triggering control and show progress. They do not unmount the form.

## 10. Tests

### 10.1 Placement

Tests are **co-located** with the file they test, named `<file>.test.ts` or `<file>.test.tsx`. Vitest picks up `src/**/*.test.{ts,tsx}`. `.tsx` tests run in `jsdom`. `.ts` tests run in `node`.

A helper that several test files share sits beside them, named for what it holds and without `.test`, so Vitest does not run it as a test, and inside `app/` without a Next.js file name, so it is not a route: `app/(learner)/play/test-api.ts` is the fake API (responses, content, progress, `serveApi()`) that the play pages' tests run their real loaders over. `vi.mock()` and `vi.hoisted()` stay in each test file, since Vitest hoists them per file.

| What                                | Kind of test                                                                                      | Example                      |
| ----------------------------------- | ------------------------------------------------------------------------------------------------- | ---------------------------- |
| `model/` pure functions, reducers   | Unit (node), exhaustive edge cases                                                                | `scoring.test.ts`            |
| `api/` adapters                     | Unit, with `@/lib/api` mocked to return `createApiClient({ baseUrl, fetch })` over a fake `fetch` | `lessons-api.test.ts`        |
| Shared `lib/` utilities             | Unit (node), with `fetch` and `next/headers` injected or mocked                                   | `api-proxy.test.ts`          |
| Hooks with logic                    | `renderHook` (jsdom)                                                                              | `use-lesson-session.test.ts` |
| Components                          | Behavior + accessibility (jsdom)                                                                  | `LessonCard.test.tsx`        |
| Full user journeys across the stack | End-to-end in `tests/e2e/`                                                                        | `tests/e2e/smoke.sh`         |

### 10.2 Component tests cover behavior and accessibility

Component tests use Testing Library and `vitest-axe`. `apps/web/vitest.setup.ts` registers the `@testing-library/jest-dom` matchers (`toBeInTheDocument`, `toHaveTextContent`, …) and the `vitest-axe` matcher (`toHaveNoViolations`), unmounts rendered trees after each test, and stands in for the modal `<dialog>`, which jsdom lacks: `showModal()` opens it and focuses its first button, Escape fires a cancelable `cancel` and closes it unless that was cancelled, and `close()` fires `close`. It does not keep the focus inside, as a browser's modal does. Vitest globals are off, so import `describe`, `it`, `expect`, and `vi` from `vitest`. `src/features/profile/components/ProfileSetup.test.tsx` is the reference example. Component tests:

- query the way a user perceives the page: `getByRole`, `getByLabelText`, `getByText`. Use `getByTestId` only when no accessible query exists.
- interact through `userEvent`, not by calling props or setting state
- assert on what the user sees or on callbacks the component promises to call
- run an axe check on each meaningful state

They do **not** assert on internal state, hook calls, CSS class names, component instance methods, or snapshot the whole DOM.

```tsx
// src/features/lessons/components/LessonCard.test.tsx
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { axe } from "vitest-axe";

import { LessonCard } from "./LessonCard";

const lesson = {
  id: "l-1",
  title: "Greetings",
  wordCount: 12,
  publishedAt: "2026-09-01T00:00:00Z",
};

describe("LessonCard", () => {
  it("starts the lesson when the user clicks start", async () => {
    const onStart = vi.fn();
    render(<LessonCard lesson={lesson} onStart={onStart} />);

    await userEvent.click(screen.getByRole("button", { name: "Start lesson" }));

    expect(onStart).toHaveBeenCalledWith("l-1");
  });

  it("exposes the lesson as a labelled article", () => {
    render(<LessonCard lesson={lesson} onStart={vi.fn()} />);

    expect(
      screen.getByRole("article", { name: "Greetings" }),
    ).toBeInTheDocument();
  });

  it("has no accessibility violations", async () => {
    const { container } = render(
      <LessonCard lesson={lesson} onStart={vi.fn()} />,
    );

    expect(await axe(container)).toHaveNoViolations();
  });
});
```

```tsx
// ❌ implementation details
expect(container.querySelector(".bg-emerald-600")).not.toBeNull();
expect(useLessonSessionSpy).toHaveBeenCalled();
expect(container).toMatchSnapshot();
```

### 10.3 Test principles

- Test domain rules in `model/` without React. They are the most valuable and cheapest tests.
- Mock at the adapter or generated-client boundary, never `fetch` inside components.
- Build test data with small factory functions per feature (`makeLesson({ title: "…" })`), not shared giant fixtures.
- Tests are deterministic: inject time and randomness (for example exercise shuffling) into `model/` functions.

## 11. Enforcement summary

| Convention                                                           | Mechanism                                                      |
| -------------------------------------------------------------------- | -------------------------------------------------------------- |
| Strict compiler options                                              | `tsconfig.json` → `pnpm typecheck:web`                         |
| No `any`, unsafe `any` usage, `!`, object-literal `as`, bare `@ts-*` | `eslint.config.mjs` → `pnpm lint:web`                          |
| Type-only imports                                                    | `consistent-type-imports` → `pnpm lint:web`                    |
| No deep imports into other features                                  | `no-restricted-imports` → `pnpm lint:web`                      |
| Shared folders don't import features                                 | `no-restricted-imports` (scoped override) → `pnpm lint:web`    |
| Rules of hooks, React Compiler-safe patterns                         | `eslint-plugin-react-hooks` (recommended) → `pnpm lint:web`    |
| Static JSX accessibility checks                                      | `eslint-plugin-jsx-a11y` (recommended) → `pnpm lint:web`       |
| Next.js best practices (`next/link`, `next/image`, `next/script`)    | `@next/eslint-plugin-next` (core-web-vitals) → `pnpm lint:web` |
| No axe violations in rendered components                             | `vitest-axe` in component tests → `pnpm test:web`              |
| Generated client matches FastAPI                                     | `pnpm contract:check`                                          |
| Formatting                                                           | Prettier → `pnpm format:check:web`                             |
| Page thinness, prop typing, `"use client"` placement, test style     | Code review against this document                              |

## 12. Current state and known gaps

`src/features/profile` is the reference implementation of these conventions: a thin `app/(learner)/play/welcome/page.tsx`, a server adapter that calls `GET /api/v1/profile` (operation `profile_get`) through the typed client and checks it with `zod` (`schemas.ts`), a browser adapter for the `PUT`, pure logic in `model/` (the setup reducer), presentational components, and co-located tests.

`src/features/auth` is the reference for the rest:

- browser-side adapters for mutations (sign-up, sign-in, sign-out, password reset);
- the server-only session lookups `getCurrentUser()` and `getAuthState()`, wrapped in React `cache()` and exported from `server.ts` (§5.4). They skip the API call when the request has no `montelingo_session` cookie;
- the site header (`SiteHeader`, in `(site)/layout.tsx` and the root `not-found.tsx`) with its account controls and `SignOutButton` (§5.4);
- route protection: the proxy fast path (`edge.ts`, `signInRedirectFor()`), the requested-path header for layouts (`withRequestedPath()`, `requestedPathWithin()`), the reference protected page, `/account`, and the reference protected section, `/play` (§5.4);
- form validation with `zod` (`schemas.ts`);
- the open-redirect guard `safeRedirectPath()`, and `postAuthRedirectPath()`, which sends a missing or unsafe destination, or one that is an auth page (`/sign-in`, `/sign-up`, `/forgot-password`, `/reset-password`, in any case or encoding, with or without a trailing slash), to the map, `/play`, so a learner lands there after signing in. Pages and forms use the latter for where to go after signing in, and `authPageHref()` leaves out a `?next=` that is `/play`. Signing out still goes to `/`;
- error-code mapping in `errors.ts`;
- the sign-in and sign-up pages (`src/app/(welcome)/sign-in/`, `src/app/(welcome)/sign-up/`, #153): thin routes that redirect a signed-in user (and treat a failed session lookup as signed out; sign-in does not redirect when it shows a notice, see below) and render `SignInForm` / `SignUpForm`. The forms run on the `useAuthForm()` hook, whose state is a pure reducer in `model/form-state.ts`: client validation shown on blur and on submit, API field errors on the matching field, and focus moved to the first invalid field (`focusOnError: "field"`, the default) or to an error summary (`"summary"`). Sign-in and sign-up use the summary, the welcome screens' `ErrorSummary` above the fields: "Ispravi 2 stvari ispod" (`auth.form.fixBelow`, an ICU plural), counting the fields the last attempt rejected (`rejectedFieldCount`, kept until the next submit so it does not change while the user fixes them), and any error of the whole form. It takes focus and holds a `role="alert"`, as the GOV.UK error summary does. The other forms show errors of the whole form in a `FormAlert`. The hook also holds the submit button until `rate_limited`'s `Retry-After` deadline (an absolute time, re-read on every tick and when the tab or window regains focus, so throttled background timers cannot stretch it). API field errors for a value edited while the call was in flight are dropped, and a call that finishes after the form unmounts does nothing. Their submit button (`AuthSubmitButton`) is `disabled` until the page hydrates (`useIsHydrated()` in `src/lib/use-is-hydrated.ts`): before then nothing handles the submit, and a native one would post the values to the page route and lose them. A disabled default button also blocks Enter in a field, which `aria-disabled` cannot do without JavaScript. The forms still use `method="post"`, so credentials never land in a URL.
- the forgot-password and reset-password pages (`src/app/(site)/(auth)/forgot-password/`, `src/app/(site)/(auth)/reset-password/`), which, unlike sign-in and sign-up, never redirect a signed-in user and never call `/auth/me`: with no change-password page, a signed-in user may need a reset link too, and a link must work whoever is signed in.
  - `ForgotPasswordForm` shows the "Check your email" confirmation only when the API accepts the request. The API answers `204` whether or not the account exists, so the copy says "if an account exists" and no error can reveal one: enumeration protection is the API's. Every failure is shown like on the other forms (the generic, unreachable, or rate-limited message in the alert, and a `validation_error` on the email on the field, since the API's validator is stricter than ours), so nobody waits for an email that was never sent. "Send another link" returns to the form with the email filled in.
  - `/reset-password?token=…` reads the token with `parseResetToken()` (one value of 1 to 256 characters, passed on byte for byte). A missing or unusable token shows `InvalidResetLink`, with a link to request a new one; so does `invalid_reset_token` (or a `validation_error` on `token`) after submitting `ResetPasswordForm`. On success the form loads `/sign-in?notice=password-updated` as a new document with `replaceDocument()`, like sign-out: the reset revoked every session, so this drops all client state and the router cache in one request, and the replaced history entry keeps the used link out of Back. The sign-in page shows the notice even to a signed-in user instead of redirecting them, so someone who reset another account's password in this browser still sees it, and signing in as that account replaces the session. It shows a notice only for a known key in `SIGN_IN_NOTICES` (`parseSignInNotice()`), so a link can never put its own text on the page; `FormNotice` shows it until the first submit.
  - The token is a secret in the URL. Required controls: the page sets `<meta name="referrer" content="no-referrer">` and robots `noindex, nofollow` through its metadata, and `next.config.ts` sends `Referrer-Policy: no-referrer` and `X-Robots-Tag: noindex, nofollow` for `/reset-password`, because the headers apply before the browser reaches the meta tags, which Next.js renders after the stylesheet and scripts. It sets no `Cache-Control`: Next.js already sends `private, no-cache, no-store, max-age=0, must-revalidate` for this page, which is dynamic like every route (§5.4). `getBrowserApiClient()` sets `referrerPolicy: "strict-origin"` on every API call, so the confirm request (and any later call from the same document, whose `no-referrer` policy outlives client-side navigations) sends the origin as `Origin` and `Referer` for the API's CSRF check (ADR 0004), never the path or token. The token is never logged: no client code logs it, the proxy logs only the method and path, and `next.config.ts` keeps `/reset-password` out of `next dev`'s request log (`logging.incomingRequests.ignore`), which prints the query. The page never uses the token on load (mail link scanners open links), and it does not strip the token from the address bar, so a reload still works; the token is single-use with a short lifetime. Reverse proxies and ingress in front of the web app must drop query strings for `/reset-password` from their access logs, which the app cannot control.

Installed and enforced:

- React 19 (`react`, `react-dom`, and their types), matching the React version the App Router runs. See [ADR 0003](adr/0003-react-19.md).
- Testing Library (`@testing-library/react`, `user-event`, `jest-dom`) and `vitest-axe`, with matchers registered in `vitest.setup.ts`. `ProfileSetup.test.tsx` is the reference component test.
- `eslint-plugin-react-hooks`, `@next/eslint-plugin-next`, and `eslint-plugin-jsx-a11y` in `eslint.config.mjs`. Next.js's own build-time lint is disabled (`eslint.ignoreDuringBuilds`) because `pnpm lint:web` runs the same rules in CI.
- The same-origin API proxy (including the trusted client IP), the server and browser API clients, and the single base-URL source (§5.3). `server-only` marks the server modules. Vitest aliases it to its no-op entry so those modules can be unit-tested.
- The `cn()` helper in `src/lib/cn.ts`, built on `clsx` and `tailwind-merge` (v2, the line that supports Tailwind 3), extended with the custom tokens (§8.1).
- Form primitives in `src/components/ui/`: `TextField` (label, description, and error wired through `aria-describedby` and `aria-invalid`; the error may contain a link, such as "Prijavi se ovim nalogom"; `appearance="kid"` is the designers' kit field for the welcome screens, with an `icon`, a 3px ink edge, a sky edge while focused, the note on the label's row, and a red edge, fill and warning icon for an error), `PasswordField` (the same, with a show-password toggle button with `aria-pressed`; its required `toggleLabel` names it after its field, "Prikaži lozinku", "Prikaži potvrđenu lozinku", and stays the same while pressed, as a toggle button's name should), `SubmitButton` (a pending state from its `pending` prop or the parent `<form action>`; it stays focusable with `aria-disabled` and ignores clicks and Enter while pending), `FormAlert` (a `role="alert"` message that renders only when there is one; give it a new `key` per submit attempt to announce a repeated message), `FormNotice` (a polite `role="status"` message for good news, such as "Lozinka je promijenjena. Prijavi se ponovo."), and `ErrorFallback` (the body of an `error.tsx`: a message, an optional `description` in place of the default advice to check the connection, and a retry button, "Try again" unless `retryLabel` says otherwise, that refreshes the route and resets the boundary; `size="large"` makes the button a 56 px touch target). Its button's look is `ACTION_STYLE` with a size from `ACTION_SIZE_STYLES` (`action-style.ts`), which a link that is the page's main action uses too, as in `(learner)/not-found.tsx`.

- `zod` (v4) for runtime validation of form input (§5.2).
- The learner area (§8.2): `src/features/learner` (`LearnerShell` with its Back and Home controls, and the area's neutral `LearnerPageSkeleton`), the `(learner)` route group with its boundaries, and the card primitives `TileBadge`, `CardGrid`, and `PlaceholderArt` in `src/components/ui/`, which the map screens use.
- Design tokens in `tailwind.config.ts` (§8.1), and a `cn()` that knows the custom ones. The designers' kit's shared class names (`FOCUS_RING`, `BIG_BUTTON`, `SMALL_LINK`, `ICON_BUTTON`) live once, in `src/components/ui/kid-styles.ts`, for the welcome, auth, setup and map screens, the learner controls and the lesson cards.
- The map feature slice (#65): `src/features/map`, the only place that knows the content and progress API. `server.ts` exports `listRegions()`, `getRegion()`, `getLocation()` (which call `notFound()` for `content_not_found` and throw anything else to the error boundary) and `getProgress()` (a failure is `{ status: "error" }`, so content still renders; only a `401` is thrown, since signed out is not missing progress), each wrapped in React `cache()`. `server.ts` also exports the error mapping (`toMapErrorMessage()`), which needs the API client. `index.ts` exports the domain types, `MapElementState` and the SVG map contract types, `joinProgress()` (an item missing from progress is `loading`, never `available`; a failed progress makes every item `error`) and `pickNextPlace()`.
- The map and region screens (#67, §8.2): `server.ts` adds the loaders `loadMap()` and `loadRegionScreen()` (content and progress in parallel, joined by the pure functions in `model/screens.ts`), `loadRegionName()` for the region page's metadata, and the place gate `assertLocationOpen()`, which returns a place only when it and its region are open. Each loader turns a `401` from any of its calls into a redirect to sign in, returning to its own screen (`/play`, `/play/<region>`, or `/play/<region>/<location>`): `play/layout.tsx` checks the session on full loads only, so this is what catches a session that ends mid-visit. The `401` check is `isSignedOut()` / `redirectOnSignedOut()` in `errors.ts`, beside `notFoundOnMissingContent()`; the loaders catch, redirect on a `401`, and rethrow everything else, so `notFound()` and other Next.js signals pass through. `index.ts` adds `MapHome`, `RegionScreen` (both thin wrappers over a private `MapScreen` frame, with the SVG map, its chrome, and the level card), their skeletons, `parseMapNotice()`, the paths (`regionPath()`, `locationPath()`), and the screen data types. The redirect rules and `withMapNotice()` stay inside the feature. The pages stay thin: they read params, call one loader (which redirects a locked region or an ended session), and render one feature component.
- The place screen (#68, §8.2): `play/[regionId]/[locationId]/page.tsx` calls `assertLocationOpen()` and renders `LocationScreen`; its `generateMetadata()` calls the same gate over the same cached calls, so the tab never names a place the learner may not open. `index.ts` adds `LocationScreen` and `LocationScreenSkeleton`; `ChapterCard`, `GamesArea` and `WordCard` stay inside the feature. `test-fixtures.ts` adds `makeWord()`, `makeChapter()`, `makeLocationDetail()` and `seedLocationDetail()` (Podgorica, Ulcinj and Tivat from the content seed). The skeletons' shared pieces, `SkeletonScreen`, `SkeletonTextLine`, `SkeletonCard` and `CardGridSkeleton`, are in `src/components/ui/` (§9.2), and the play pages' tests share one fake API, `app/(learner)/play/test-api.ts` (§10.1).

Known gaps to close as real features land:

- Import ordering (§7.2) and naming conventions (§7.1) are enforced only in code review.
