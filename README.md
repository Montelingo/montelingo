# Montelingo

Minimal runnable monorepo where the frontend (`apps/web`) and backend
(`apps/api`) install, run, test, and build independently, while Docker
Compose provides shared local infrastructure (PostgreSQL and Mailpit).

The workspace uses pnpm workspaces (`apps/web`, `packages/*`) and a uv
workspace (`apps/api`) rather than a monorepo orchestrator such as Nx or
Turborepo; root `package.json` scripts wrap each app's commands (see
[ADR 0001](docs/adr/0001-monorepo-without-heavyweight-orchestrator.md)).

## Documentation

- [FastAPI modular-monolith boundaries and rules](docs/fastapi-modular-monolith.md)
- [Frontend architecture conventions](docs/frontend-architecture.md)
- [API conventions](docs/architecture/api-conventions.md)
- [Deployment: staging on Hetzner with Compose and Caddy](docs/deployment.md)
- [SVG map contract](docs/product/map-contract.md) and the [content manifest](docs/product/content-manifest.md)
- Architecture decision records:
  - [ADR 0001: Monorepo without a heavyweight orchestrator](docs/adr/0001-monorepo-without-heavyweight-orchestrator.md)
  - [ADR 0002: OpenAPI contract and client generation](docs/adr/0002-openapi-contract-and-client-generation.md)
  - [ADR 0003: Upgrade the web app to React 19](docs/adr/0003-react-19.md)
  - [ADR 0004: Session-based authentication](docs/adr/0004-session-based-authentication.md)
  - [ADR 0005: Content model and map state](docs/adr/0005-content-model-and-map-state.md)
  - [ADR 0006: Lessons and games](docs/adr/0006-lessons-and-games.md)
  - [ADR 0007: More than one player per account](docs/adr/0007-more-than-one-player.md)
  - [ADR 0008: Children's data, consent, deletion and retention](docs/adr/0008-childrens-data-and-privacy.md)
  - [ADR 0009: Stars and hearts](docs/adr/0009-stars-and-hearts.md)
  - [ADR 0010: Offline behaviour](docs/adr/0010-offline.md)
  - [ADR 0011: Interface language and content language](docs/adr/0011-interface-language.md)

All Markdown files are formatted with Prettier (`pnpm format:docs` to fix,
`pnpm format:check:docs` to check; CI runs the check).

## Repository structure

```
.
├── .github/
│   ├── workflows/          # ci.yml, containers.yml, e2e.yml, deploy.yml
│   └── CODEOWNERS
├── apps/
│   ├── api/                # FastAPI backend (uv project)
│   │   ├── app/
│   │   │   ├── api/v1/     # /api/v1 router (aggregates module routers)
│   │   │   ├── core/       # settings, error codes/handlers, request IDs
│   │   │   ├── db/         # async SQLAlchemy engine/session, Base
│   │   │   ├── modules/    # business modules (auth, users, health, content, progress); see docs/fastapi-modular-monolith.md
│   │   │   ├── schemas/    # shared API schemas (error envelope, pagination)
│   │   │   └── main.py     # create_app() application factory
│   │   ├── alembic/        # Alembic env + versions
│   │   ├── scripts/        # export_openapi.py (writes packages/api-client/openapi.json)
│   │   ├── tests/          # pytest: contract/ and unit/ tests
│   │   ├── alembic.ini
│   │   ├── Dockerfile
│   │   └── pyproject.toml
│   └── web/                # Next.js frontend (pnpm project)
│       ├── public/
│       ├── src/
│       │   ├── app/        # App Router (layout, page, globals.css, /api/* proxy route)
│       │   ├── features/   # feature slices (auth, home, map, profile, games, lessons, learner: API adapters, model, UI, tests)
│       │   ├── components/ # shared, domain-free UI primitives (form fields)
│       │   └── lib/        # shared utilities (API clients, /api/* proxy, cn, fonts)
│       ├── Dockerfile
│       ├── eslint.config.mjs
│       ├── next.config.ts
│       ├── tailwind.config.ts
│       ├── vitest.config.ts
│       ├── vitest.setup.ts # registers jest-dom and vitest-axe matchers
│       └── package.json
├── packages/
│   └── api-client/         # @app/api-client: generated OpenAPI types + openapi-fetch client
│       ├── openapi.json    # committed OpenAPI schema exported from apps/api
│       ├── scripts/        # check-generated.mjs (pnpm contract:check)
│       └── src/            # client.ts, index.ts, generated/schema.ts
├── tests/
│   └── e2e/                # smoke.sh: Docker Compose stack smoke test (pnpm e2e:smoke)
├── docs/
│   ├── adr/                # architecture decision records
│   ├── architecture/       # API conventions
│   ├── fastapi-modular-monolith.md
│   └── frontend-architecture.md
├── deploy/                 # deploy.sh, compose.sh, backup.sh, purge.sh (run in each environment's folder on the server, see docs/deployment.md)
├── compose.yaml
├── compose.prod.yaml       # one environment (staging or production): GHCR images, its own database, no published ports
├── compose.edge.yaml       # the edge stack: one Caddy for every environment, owns ports 80/443
├── Caddyfile               # Caddy's sites: one per domain, with noindex and basic auth per site
├── package.json            # root scripts wrapping pnpm/uv commands; Prettier for Markdown
├── pnpm-workspace.yaml     # pnpm workspace (apps/web, packages/*)
├── pnpm-lock.yaml
├── pyproject.toml          # uv workspace root (apps/api member)
├── uv.lock
├── .python-version         # Python version for uv (local, CI, API image)
├── .env.example
├── .env.production.example # settings for one environment (real files: /opt/montelingo/{staging,production}/.env)
├── .env.edge.example       # settings for the edge stack (real file: /opt/montelingo/edge/.env)
├── .editorconfig
├── .dockerignore
└── .gitignore
```

## Prerequisites

- Node.js 22+, `pnpm` (pinned via `packageManager` in [package.json](package.json))
- Python 3.12 (pinned in [.python-version](.python-version); `uv` downloads it if
  missing), [`uv`](https://docs.astral.sh/uv/) 0.12.1 (pinned via `required-version`
  in [pyproject.toml](pyproject.toml); install it with `uv self update 0.12.1`)
- Docker + Docker Compose

Copy `.env.example` to `.env` (or export the variables) before running Compose.

## Development workflow

```bash
uvx pre-commit install   # once per clone: checks staged files on every commit
pnpm check               # everything CI runs except the Docker and E2E jobs
```

The [pre-commit hooks](.pre-commit-config.yaml) block merge-conflict markers,
run ruff on `apps/api`, Prettier on Markdown and `apps/web`, and
`uv lock --check` when `pyproject.toml` or `uv.lock` change. They use the
repo's own tool versions, so they agree with CI. Run `pnpm check` before
opening a pull request; the [PR template](.github/pull_request_template.md)
lists the rest.

The uv version is pinned in three places that must change together: the root
`pyproject.toml` (`required-version`), `UV_VERSION` in
[ci.yml](.github/workflows/ci.yml), and [apps/api/Dockerfile](apps/api/Dockerfile).

## Frontend (`apps/web`)

```bash
pnpm install
pnpm dev:web         # next dev
pnpm test:web        # vitest run (Testing Library + vitest-axe for components)
pnpm lint:web        # eslint . --max-warnings 0
pnpm typecheck:web   # tsc --noEmit
pnpm build:web       # next build (output: "standalone")
```

Styling: Tailwind CSS v3 (`tailwind.config.ts`, `postcss.config.mjs`,
`@tailwind` directives in `src/app/globals.css`), styled with utility classes
directly in components.

## Backend (`apps/api`)

```bash
uv sync --project apps/api --all-groups
uv run --project apps/api fastapi dev apps/api/app/main.py
pnpm run format:check:api   # ruff format --check
pnpm run lint:api           # ruff check
pnpm run typecheck:api      # mypy
pnpm run test:api           # pytest
pnpm run db:upgrade         # alembic upgrade head
pnpm run db:seed            # upgrade the schema, then safely upsert content data
pnpm run db:check           # alembic check (drift detection)
```

All `pnpm run *:api` / `db:*` scripts are thin wrappers around `uv run
--project apps/api ...` (see [package.json](package.json)) so the exact same
commands run locally and in CI. Alembic's `script_location` is relative to
the current working directory, so `-c apps/api/alembic.ini` must always be
invoked from the repository root (not from inside `apps/api/`).

Health endpoints (under the central `/api/v1` router):

- `GET /api/v1/health/live` — always returns `{"status": "ok"}` when the process is up.
- `GET /api/v1/health/ready` — returns `200 {"status": "ready"}` when PostgreSQL
  is reachable, or `503` with the shared error envelope
  (`code: "service_unavailable"`) otherwise (fails safe).

## Local Docker Compose

```bash
docker compose up --build   # postgres + api + web (production-style images)
docker compose down
```

- PostgreSQL is only reachable from `api` through the Compose network
  (`internal`); a nonproduction host port (`5433:5432`) is exposed only for
  local developer tooling (e.g. running Alembic from the host).
- Mailpit accepts SMTP traffic from the API on the internal network and exposes
  its local inbox at http://localhost:8025.
- Browsers reach the API through the web's same-origin `/api/*` proxy, which
  forwards to `API_INTERNAL_BASE_URL` (read at runtime, so the same `web` image
  works against any API). It sends the API a client IP only from a trusted
  edge in front of the web (`TRUSTED_PROXY_HOPS`); locally that is `0`, so the
  API sees the web container's address. See
  [frontend architecture §5.3](docs/frontend-architecture.md#53-server-side-and-browser-side-calls).
- `web` and `api` support live-reload only via the `dev` profile
  (`api-dev`, `web-dev` services): `docker compose --profile dev up --build`.
- All build contexts are project-relative (`context: .` with app-specific
  Dockerfiles), and a root `.dockerignore` keeps the build context small.
- No secrets are committed; `.env.example` only contains safe local placeholders.
- The API image runs Alembic migrations then starts the server; it does not
  run the test suite on container startup.

## Continuous Integration

CI runs the same commands documented above: the root-level `pnpm run

<script>` wrappers, or (in jobs that only install uv) the exact `uv run
--project apps/api ...` commands those wrappers call. Nothing in CI runs
bespoke validation logic that isn't also reproducible on a developer machine. Workflows live in
[.github/workflows](.github/workflows) and run on every pull request, on
pushes to `main`, and on demand (`workflow_dispatch`):

- **`ci.yml`** — the required status check for pull requests. Five
  independent jobs:
  - `frontend`: `pnpm run format:check:web`, `lint:web`, `typecheck:web`,
    `test:web`, `build:web`.
  - `backend`: the commands behind `format:check:api`, `lint:api`,
    `typecheck:api`, `db:upgrade` (against a Postgres service container),
    then `test:api` (JUnit results uploaded as an artifact).
  - `database`: applies Alembic migrations to a fresh Postgres service
    container and runs the `db:check` command to catch model/migration drift.
  - `contract`: regenerates and diffs the OpenAPI spec / TypeScript client
    (`pnpm run contract:check`) and type-checks the generated client
    (`pnpm run typecheck:api-client`), so `packages/api-client` can never
    silently drift from `apps/api`.
  - `docs`: `pnpm run format:check:docs` (Prettier over every Markdown file).
- **`containers.yml`** — builds the production `apps/api` and `apps/web`
  Docker images, scans them with Trivy (fails on CRITICAL/HIGH
  vulnerabilities), and, only on pushes to `main`, pushes the images to the
  GitHub Container Registry tagged by commit SHA, branch, and semver (when
  applicable).
- **`e2e.yml`** — runs `docker compose up --build` for the full production
  stack (`postgres` + `api` + `web`) and then `pnpm run e2e:smoke`
  ([tests/e2e/smoke.sh](tests/e2e/smoke.sh)), which polls both services'
  health endpoints and asserts they return `200`. Compose logs are uploaded
  as an artifact on failure, and the stack is always torn down
  (`docker compose down -v`) at the end of the job.

## Validation performed

The following was run and verified locally:

- `pnpm run format:check:web`, `lint:web`, `typecheck:web`, `test:web`,
  `build:web` — all pass (production build with `output: "standalone"`,
  Tailwind CSS compiled via PostCSS).
- `pnpm run format:check:api`, `lint:api`, `typecheck:api`, `test:api` — all
  pass (health endpoints plus OpenAPI contract checks).
- `pnpm run db:upgrade` and `pnpm run db:check` against a local PostgreSQL
  container — succeed with no drift.
- `pnpm run contract:check` and `pnpm run typecheck:api-client` — pass,
  confirming `packages/api-client` matches the live OpenAPI schema.
- Both `apps/api/Dockerfile` and `apps/web/Dockerfile` build successfully
  (`runtime` target) with `uv.lock` / `pnpm-lock.yaml` respected
  (`uv sync --locked`, matching lockfiles).
- `docker compose up --build` started `postgres`, `api`, and `web`; all
  reported healthy, and `pnpm run e2e:smoke` passed against the running
  stack. `docker compose down` cleanly removed containers and the network.
- All three workflow YAML files (`ci.yml`, `containers.yml`, `e2e.yml`)
  parse successfully and their lockfile-dependent steps
  (`uv sync --locked`, `pnpm install --frozen-lockfile`) succeed against the
  committed lockfiles.
