# Deployment

Staging and production run side by side on one Hetzner server with Docker Compose, each with its own database. One Caddy, in its own edge stack, terminates TLS for both domains and is the only public service. Each environment's web reaches its own API over that environment's internal network through its same-origin `/api/*` proxy, so the APIs and databases never publish a port and the two environments never see each other's API or database.

```text
                           ┌──edge──▶ staging-web:3000 ──staging internal──▶ api ──▶ postgres
Internet ──443──▶ caddy ───┤                                                  └──▶ Resend SMTP (587)
                           └──edge──▶ production-web:3000 ──production internal──▶ api ──▶ postgres
```

On the server:

```text
/opt/montelingo/
  edge/         compose.edge.yaml, Caddyfile, .env        one Caddy for both domains, owns 80/443
  staging/      compose.prod.yaml, deploy/, .env,         postgres + migrate + api + web,
                backups/, .image-tag.env                  project `montelingo`, 172.30.0.0/24
  production/   the same, with its own .env               project `montelingo-production`, 172.31.0.0/24
```

The two environment folders hold the same files from the repo; only `.env` differs. `APP_PROJECT_NAME` decides the names of the containers, the `postgres_data` volume and the internal network, so the two never share any of them. Staging keeps the default project name `montelingo`, and with it the volume `montelingo_postgres_data` it has always used. Only each `web` joins the shared Docker network `edge`, as `staging-web` or `production-web` (from `APP_ENVIRONMENT`), which are the names the Caddyfile proxies to.

| File                                                              | Role                                                                                                                |
| ----------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| [`compose.prod.yaml`](../compose.prod.yaml)                       | One environment: GHCR images pinned by `IMAGE_TAG`, a one-shot `migrate` service, log rotation, no published ports  |
| [`compose.edge.yaml`](../compose.edge.yaml)                       | The edge stack: Caddy on 80/443, joined to the `edge` network                                                       |
| [`Caddyfile`](../Caddyfile)                                       | One site per domain: TLS, HTTP→HTTPS, HSTS. Staging adds `noindex` and basic auth (except `/api/v1/health/*`)       |
| [`.env.production.example`](../.env.production.example)           | Every setting of one environment, with staging's values and production's in the comments. Real files are mode `600` |
| [`.env.edge.example`](../.env.edge.example)                       | The edge stack's settings: domains, ACME email, staging's basic auth                                                |
| [`deploy/deploy.sh`](../deploy/deploy.sh)                         | One deploy of the environment it lives in: pull, migrate, start, wait until healthy                                 |
| [`deploy/compose.sh`](../deploy/compose.sh)                       | `docker compose` on the environment it lives in, with the deployed image tag                                        |
| [`deploy/backup.sh`](../deploy/backup.sh)                         | Nightly `pg_dump` of that environment to its own Storage Box folder                                                 |
| [`deploy/purge.sh`](../deploy/purge.sh)                           | Nightly retention job of that environment: expired sessions and reset tokens, inactive accounts                     |
| [`.github/workflows/deploy.yml`](../.github/workflows/deploy.yml) | Deploys `main` to `/opt/montelingo/staging` after the Containers workflow has pushed its images                     |

The scripts in `deploy/` work on the folder above them, so `/opt/montelingo/staging/deploy/compose.sh` is staging and `/opt/montelingo/production/deploy/compose.sh` is production. Nothing in them is tied to `/opt/montelingo`. In the commands below, `<env>` is `staging` or `production`.

Secrets live only in the three `.env` files on the server and in the GitHub `staging` environment. They never go into git, an issue, a PR or a chat.

## 1. First-time server setup

The full checklist, including the Hetzner Cloud Firewall, DNS, the email provider and monitoring, is [#77](https://github.com/Montelingo/montelingo/issues/77). The server-side commands:

```bash
# As root: Docker from Docker's repository (https://docs.docker.com/engine/install/ubuntu/), then
adduser --disabled-password --gecos "" deploy
usermod -aG docker deploy
install -d -o deploy -g deploy /opt/montelingo /opt/montelingo/edge /opt/montelingo/staging

# As deploy: the GitHub Actions key (public half only)
install -d -m 700 ~/.ssh
echo "ssh-ed25519 AAAA... github-actions-deploy" >> ~/.ssh/authorized_keys
chmod 600 ~/.ssh/authorized_keys

# The network that Caddy shares with every web (deploy.sh also creates it)
docker network create edge

# Staging's settings, filled in from .env.production.example
cd /opt/montelingo/staging
nano .env && chmod 600 .env
```

Generate the values in each environment's `.env` on the server:

- `POSTGRES_PASSWORD`: `openssl rand -hex 32`, a different one per environment. Use hex because the password becomes part of the API's database URL.
- `MONTELINGO_SMTP_PASSWORD`: that environment's own Resend key (see [Email](#email)).

If the GHCR images are private, log the `deploy` user in once with a token that only has `read:packages`:

```bash
docker login ghcr.io -u <github-user>   # paste the token when asked
```

The first deploy (section 2) copies `compose.prod.yaml` and `deploy/` into the staging folder. Then start the edge stack.

### The edge stack

`/opt/montelingo/edge` holds `compose.edge.yaml` and `Caddyfile` from the repo, and a `.env` filled in from `.env.edge.example`:

- `STAGING_BASIC_AUTH_HASH`: `docker run --rm caddy:2.8.4-alpine caddy hash-password`. Put the hash in single quotes, since it contains `$`.
- `STAGING_DOMAIN` and, once production exists, `PRODUCTION_DOMAIN`: the same values as `APP_DOMAIN` in each environment's `.env`.

```bash
cd /opt/montelingo/edge
# compose.edge.yaml and Caddyfile from main, for example:
#   scp compose.edge.yaml Caddyfile deploy@<server>:/opt/montelingo/edge/
nano .env && chmod 600 .env
docker compose -f compose.edge.yaml run --rm caddy caddy validate --config /etc/caddy/Caddyfile
docker compose -f compose.edge.yaml up -d
```

Deploys never touch this stack: the Deploy workflow copies nothing into `edge/`, and `deploy.sh` only starts or restarts its own environment's containers. If a web is down, Caddy answers `502` for that domain only.

To change the Caddyfile or the edge `.env` later (a new domain, a new basic-auth password), copy the new file, validate, and recreate Caddy. This is the only step that restarts Caddy, for a second or two, for both domains:

```bash
cd /opt/montelingo/edge
docker compose -f compose.edge.yaml run --rm caddy caddy validate --config /etc/caddy/Caddyfile
docker compose -f compose.edge.yaml up -d --force-recreate
```

`--force-recreate` matters: the Caddyfile is mounted as a single file, and a copied file is a new file that a running container doesn't see.

### Adding production

1. **DNS**: point production's domain at the server, and `www` too: Caddy redirects it to the bare domain and needs the record for its certificate.
2. **Folder and settings**: `install -d -o deploy -g deploy /opt/montelingo/production`, then a `.env` from `.env.production.example` with production's values: `APP_ENVIRONMENT=production`, `APP_PROJECT_NAME=montelingo-production`, `APP_SUBNET=172.31.0.0/24`, `APP_DOMAIN=<production domain>`, its own `POSTGRES_PASSWORD` and its own Resend key (`montelingo-production-smtp`). Remove the `*_MEM_LIMIT` lines: only staging is capped.
3. **Files**: copy `compose.prod.yaml` and `deploy/` from the commit you deploy into the folder (`rsync -a compose.prod.yaml deploy deploy@<server>:/opt/montelingo/production/`).
4. **Deploy**: `IMAGE_TAG=sha-<commit> /opt/montelingo/production/deploy/deploy.sh`. It creates a new, empty database (`montelingo-production_postgres_data`), migrates it and seeds the content.
5. **Edge**: set `PRODUCTION_DOMAIN` in `/opt/montelingo/edge/.env` and recreate Caddy as above. Caddy gets the certificate on the first request.
6. **Cron and backups**: add production's lines from section 5, with its own Storage Box folder.
7. **Monitoring**: add production's `/api/v1/health/ready` to the uptime monitor.

The Deploy workflow only deploys staging. Until a production deploy job exists, production is deployed by hand with step 4, using a commit that already runs on staging.

### Moving staging into `/opt/montelingo/staging` (one time)

Staging used to live directly in `/opt/montelingo`, with Caddy in its own stack. Moving it keeps its database: the project name stays `montelingo`, so the volume `montelingo_postgres_data` is the same one. Caddy moves to the edge stack and gets new certificates (a new volume), and basic auth on staging is on from here.

Merge the change that introduced this layout first. Its deploy copies `compose.prod.yaml` and `deploy/` into `/opt/montelingo/staging` and then fails with `.env is missing`, which is expected: the old staging keeps running untouched, and so does every later deploy until the move is done. Before you move anything, comment out the old `backup.sh` and `purge.sh` cron lines (`crontab -e` as `deploy`): once `.env` has moved, the old `backup.sh` can't dump, but it still syncs an empty folder with `--delete` and wipes the Storage Box. Then, on the server, as `deploy` (`sudo -iu deploy`), so the new files belong to the user that cron and the Deploy workflow run as. Staging is down for about a minute, between step 4 and step 5.

```bash
# 1. A fresh backup with the old script, just in case
cd /opt/montelingo
BACKUP_REMOTE=<storage box>:montelingo-backups deploy/backup.sh

# 2. The edge stack, prepared but not started (the old Caddy still holds 80/443).
#    Its settings come from staging's .env.
install -d /opt/montelingo/edge && cd /opt/montelingo/edge
curl -fsSLO https://raw.githubusercontent.com/Montelingo/montelingo/main/compose.edge.yaml
curl -fsSLO https://raw.githubusercontent.com/Montelingo/montelingo/main/Caddyfile
grep -E '^(ACME_EMAIL|STAGING_DOMAIN|STAGING_BASIC_AUTH_USER|STAGING_BASIC_AUTH_HASH)=' /opt/montelingo/.env > .env
chmod 600 .env
docker network inspect edge >/dev/null 2>&1 || docker network create edge
docker compose -f compose.edge.yaml config --quiet && echo ok

# 3. Staging's files into its folder, and its .env in the new names
cd /opt/montelingo
mv .env .image-tag.env backups staging/
[ -f .image-tag.previous.env ] && mv .image-tag.previous.env staging/
cd /opt/montelingo/staging
sed -i -e 's/^STAGING_DOMAIN=/APP_DOMAIN=/' -e '/^ACME_EMAIL=/d' -e '/^STAGING_BASIC_AUTH_/d' .env
printf '\nAPP_ENVIRONMENT=staging\nAPP_PROJECT_NAME=montelingo\nAPP_SUBNET=172.30.0.0/24\n' >> .env
deploy/compose.sh config --quiet && echo ok

# 4. Restart staging with the new layout. --remove-orphans in deploy.sh removes
#    the old Caddy container, which frees 80/443. Web is recreated to join the
#    edge network; postgres and its volume stay as they are.
IMAGE_TAG=$(sed -n 's/^IMAGE_TAG=//p' .image-tag.env) deploy/deploy.sh

# 5. Start the edge stack
cd /opt/montelingo/edge
docker compose -f compose.edge.yaml up -d
docker compose -f compose.edge.yaml logs -f caddy   # until "certificate obtained successfully"
```

Then:

1. Check `https://<staging-domain>/api/v1/health/ready` (`200`, no password) and `https://<staging-domain>/` (asks for the password), and sign in.
2. Point the cron entries at the new folder (section 5). Staging's Storage Box folder becomes `montelingo-backups/staging`; move the existing dumps there, so they keep expiring:
   ```bash
   ssh -p 23 <storage box> mkdir montelingo-backups/staging
   ssh -p 23 <storage box> mv montelingo-backups/daily montelingo-backups/weekly montelingo-backups/staging/
   ```
3. Run **Actions → Deploy → Run workflow** with the latest `main` commit, so the last deploy is green again.
4. Once the edge stack has run for a day, remove what the old layout left behind: `rm -r /opt/montelingo/compose.prod.yaml /opt/montelingo/Caddyfile /opt/montelingo/deploy`, and the old Caddy volumes, `docker volume rm montelingo_caddy_data montelingo_caddy_config`.

### GitHub

In **Settings → Environments → staging**:

| Name                 | Kind     | Value                                                             |
| -------------------- | -------- | ----------------------------------------------------------------- |
| `DEPLOY_HOST`        | secret   | Server IP or hostname                                             |
| `DEPLOY_USER`        | secret   | `deploy`                                                          |
| `DEPLOY_SSH_KEY`     | secret   | Private half of the deploy key                                    |
| `DEPLOY_KNOWN_HOSTS` | secret   | `ssh-keyscan -t ed25519 <host>`, checked against the server       |
| `STAGING_URL`        | variable | `https://<staging-domain>`, used for the post-deploy health check |

Until `DEPLOY_HOST` and `DEPLOY_USER` exist, the Deploy workflow skips with a warning instead of failing.

## 2. Deploying

Every push to `main` builds and pushes `ghcr.io/montelingo/montelingo-{api,web}:sha-<commit>` (Containers workflow). When that succeeds, the Deploy workflow:

1. checks out the same commit, so the compose file matches the images,
2. copies `compose.prod.yaml` and `deploy/` to `/opt/montelingo/staging`,
3. runs `IMAGE_TAG=sha-<commit> deploy/deploy.sh` over SSH, which pulls the images, runs migrations (the `migrate` service runs before the API starts) and waits up to 5 minutes for every service to be healthy,
4. checks `$STAGING_URL/api/v1/health/ready`.

A deploy causes a few seconds of downtime for that environment while its containers restart. Caddy and the other environment keep running.

Migrations must stay backward compatible with the previous release (add columns before using them, drop them a release later), because a rollback does not undo them.

## 3. Rolling back

Run **Actions → Deploy → Run workflow** with the commit SHA of an earlier `main` commit. Its images are already in GHCR. On the server, the previous tag is in `.image-tag.previous.env`:

```bash
cd /opt/montelingo/<env>
IMAGE_TAG=$(sed -n 's/^IMAGE_TAG=//p' .image-tag.previous.env) deploy/deploy.sh
```

Images younger than a week stay on the server, so a recent rollback doesn't need to pull.

## 4. Day to day

```bash
/opt/montelingo/<env>/deploy/compose.sh ps
/opt/montelingo/<env>/deploy/compose.sh logs -f --tail=100 api
/opt/montelingo/<env>/deploy/compose.sh restart web
cat /opt/montelingo/<env>/.image-tag.env          # what is deployed
cd /opt/montelingo/edge && docker compose -f compose.edge.yaml logs -f --tail=100 caddy
```

Smoke test staging from your machine (the health endpoints are open, everything else needs basic auth). For production, leave out `SMOKE_CURL_ARGS`:

```bash
API_URL=https://<staging-domain> WEB_URL=https://<staging-domain> \
  SMOKE_CURL_ARGS="--user montelingo:<password>" bash tests/e2e/smoke.sh
```

### Email

The API sends every email (password reset, account deletion confirmation, inactive account warning) over SMTP through [Resend](https://resend.com). There is no Resend-specific code: `app/infrastructure/email.py` speaks plain SMTP, so switching provider is a change to `.env` only.

| Setting                    | Value                                                                               |
| -------------------------- | ----------------------------------------------------------------------------------- |
| `MONTELINGO_SMTP_HOST`     | `smtp.resend.com`                                                                   |
| `MONTELINGO_SMTP_PORT`     | `587` with `MONTELINGO_SMTP_SECURITY=starttls` (Hetzner blocks outbound 25 and 465) |
| `MONTELINGO_SMTP_USERNAME` | `resend`, the literal word                                                          |
| `MONTELINGO_SMTP_PASSWORD` | A Resend API key with **Sending access** only, limited to the sending domain        |
| `MONTELINGO_SMTP_FROM`     | `no-reply@montelingo.me`                                                            |

Each environment has its own key, so one can be revoked without touching the other:

| Environment | Resend API key name          | From                     |
| ----------- | ---------------------------- | ------------------------ |
| Staging     | `montelingo-staging-smtp`    | `no-reply@montelingo.me` |
| Production  | `montelingo-production-smtp` | `no-reply@montelingo.me` |

**DNS.** `montelingo.me` is verified in Resend (region EU, Ireland) and its DNS is at Namecheap (Advanced DNS). Copy the records exactly as the domain's Records tab in Resend shows them; they are, roughly:

| Host                | Type | Purpose                                                      |
| ------------------- | ---- | ------------------------------------------------------------ |
| `resend._domainkey` | TXT  | DKIM, signs mail as `montelingo.me`                          |
| `send`              | MX   | Return path for bounces (Amazon SES feedback address)        |
| `send`              | TXT  | SPF for the return path, `v=spf1 include:amazonses.com ~all` |
| `_dmarc`            | TXT  | DMARC for the whole domain, at least `v=DMARC1; p=none;`     |

Resend's records live on `send` and `resend._domainkey`, so they don't touch the root MX and SPF records of Namecheap Private Email (`info@montelingo.me`). Keep only one `_dmarc` record. To check that a message is authenticated, open it in Gmail, **⋮ → Show original**: SPF, DKIM and DMARC should all be `PASS`.

**When an email doesn't arrive.** A failed send never changes the API's answer (the reset request is always `204`, so it doesn't reveal whether an account exists). The only trace is one log line, with the recipient's domain but never the address:

```text
email_send_failed request_id=<id or "purge"> recipient_domain=gmail.com exception_type=SMTPAuthenticationError
```

```bash
# Since the API container last started (every deploy restarts it, and the
# lines from before are gone)
/opt/montelingo/<env>/deploy/compose.sh logs api | grep email_send_failed
# Only the last N minutes, e.g. right after a test
/opt/montelingo/<env>/deploy/compose.sh logs --since 15m api | grep email_send_failed
```

The nightly job (`deploy/purge.sh`) sends the inactive account warnings and deletion notices in a one-off container, so its lines (`request_id=purge`) are not in the API log but in the job's output, wherever its cron entry writes it.

| `exception_type`                          | Likely cause                                                 |
| ----------------------------------------- | ------------------------------------------------------------ |
| `gaierror`, `ConnectionRefusedError`      | Wrong `MONTELINGO_SMTP_HOST`                                 |
| `TimeoutError`, `SMTPConnectTimeoutError` | Port blocked: use 587 with `starttls`                        |
| `SMTPAuthenticationError`                 | Wrong or revoked API key, or a key limited to another domain |
| `SMTPSenderRefused`                       | `MONTELINGO_SMTP_FROM` is not on a domain verified in Resend |

If there is no such line, the email reached Resend: look it up under **Emails** in Resend (delivered, bounced or marked as spam). To send a test message with the server's settings:

```bash
/opt/montelingo/<env>/deploy/compose.sh exec -w /workspace/apps/api api python -c "
import asyncio
from app.core.config import get_settings
from app.infrastructure.email import create_email_sender, EmailMessage
asyncio.run(create_email_sender(get_settings()).send(EmailMessage(to='you@example.com', subject='Montelingo SMTP test', text_body='test')))
"
```

## 5. Backups and restore

`deploy/backup.sh` dumps its environment's database in custom format into that environment's `backups` folder (`/opt/montelingo/<env>/backups`), keeps 7 daily and 3 weekly (Sunday) dumps, and mirrors that folder to the Storage Box with `rsync` over SSH (port 23). With Hetzner server backups (7 days) on top, no dump outlives 28 days, which is what the privacy policy promises (ADR 0008). Pruning runs even if that night's dump fails. The Storage Box copies only expire through the nightly `rsync --delete`, so treat a failed backup check as urgent. Keep Storage Box snapshots off, delete any manual Hetzner server snapshot within 7 days, and delete the Storage Box folders when the server is decommissioned. The `deploy` user needs an SSH key that the Storage Box accepts.

Each environment has its own Storage Box folder, `montelingo-backups/staging` and `montelingo-backups/production`. `rsync --delete` removes everything in the target that is not in the local folder, so a shared folder, or a sync to the parent `montelingo-backups`, would delete the other environment's dumps. `backup.sh` therefore refuses a `BACKUP_REMOTE` that does not end in `/<APP_ENVIRONMENT>` from that environment's `.env`. Dumps are named `montelingo-<env>-<timestamp>.dump`.

Cron entries for `deploy` (`crontab -e`). Production's lines come with production; the two environments run a quarter of an hour apart. Failures reach us through [Healthchecks](https://healthchecks.io), not `MAILTO`: each job pings its own check when it succeeds and the check's `/fail` address when it doesn't, and a job that never runs raises an alert too. There are four checks, one per job and environment; never share one, or staging's success would hide production's failure. The ping addresses stay out of git.

```cron
15 3 * * * BACKUP_REMOTE=storagebox:montelingo-backups/staging /opt/montelingo/staging/deploy/backup.sh >> /opt/montelingo/staging/backups/backup.log 2>&1 && curl -fsS -m 10 --retry 3 https://hc-ping.com/<staging-backup> > /dev/null || curl -fsS -m 10 --retry 3 https://hc-ping.com/<staging-backup>/fail > /dev/null
45 3 * * * /opt/montelingo/staging/deploy/purge.sh > /opt/montelingo/staging/backups/purge.last.log 2>&1; s=$?; cat /opt/montelingo/staging/backups/purge.last.log >> /opt/montelingo/staging/backups/purge.log; [ $s -eq 0 ] && curl -fsS -m 10 --retry 3 https://hc-ping.com/<staging-purge> > /dev/null || curl -fsS -m 10 --retry 3 https://hc-ping.com/<staging-purge>/fail > /dev/null
30 3 * * * BACKUP_REMOTE=storagebox:montelingo-backups/production /opt/montelingo/production/deploy/backup.sh >> /opt/montelingo/production/backups/backup.log 2>&1 && curl -fsS -m 10 --retry 3 https://hc-ping.com/<production-backup> > /dev/null || curl -fsS -m 10 --retry 3 https://hc-ping.com/<production-backup>/fail > /dev/null
0 4 * * * /opt/montelingo/production/deploy/purge.sh > /opt/montelingo/production/backups/purge.last.log 2>&1; s=$?; cat /opt/montelingo/production/backups/purge.last.log >> /opt/montelingo/production/backups/purge.log; [ $s -eq 0 ] && curl -fsS -m 10 --retry 3 https://hc-ping.com/<production-purge> > /dev/null || curl -fsS -m 10 --retry 3 https://hc-ping.com/<production-purge>/fail > /dev/null
```

`storagebox` is the Storage Box's host alias in `deploy`'s `~/.ssh/config`. A new environment needs its folder before the first run (`mkdir -p /opt/montelingo/<env>/backups`): without it the shell can't open the log, and the backup never starts. The logs are in the same `backups` folder.

`deploy/purge.sh` is the nightly retention job (ADR 0008). It runs `apps/api/scripts/purge_expired.py` in a one-off API container, which deletes expired sessions, used or expired password reset tokens, and `account_deletions` rows older than 28 days. It also emails a warning to accounts unused for `MONTELINGO_INACTIVE_WARNING_DAYS` (700), and deletes accounts unused for `MONTELINGO_INACTIVE_DELETE_DAYS` (730) whose warning went out at least the difference (30 days) earlier, the same way as deleting an account by hand: cascade, `account_deletions` and the confirmation email. A warning that could not be sent is not recorded, so it is tried again the next night and the deletion waits. It prints counts only, and running it twice deletes nothing more. It runs after the backup, so the night's dump still holds that day's `account_deletions` for a restore.

Restore into a scratch database to check a dump, or into `montelingo` to recover. Run it in the folder of the environment the dump belongs to:

```bash
cd /opt/montelingo/<env>
dump=backups/daily/montelingo-<env>-<timestamp>.dump      # or fetch one from its Storage Box folder
deploy/compose.sh exec -T postgres createdb -U montelingo restore_test
deploy/compose.sh exec -T postgres pg_restore --no-owner -U montelingo -d restore_test < "$dump"
deploy/compose.sh exec -T postgres psql -U montelingo -d restore_test -c 'select count(*) from users'
deploy/compose.sh exec -T postgres dropdb -U montelingo restore_test
```

To recover the live database, stop the API and web first (`deploy/compose.sh stop api web`), then drop and recreate `montelingo`, restore into it, and redeploy the current tag. The `-U` user is `POSTGRES_USER` from `.env`.

**A restore must not bring deleted accounts back** (ADR 0008). If the dump you restored is not the newest one, delete again every account in the newest dump's `account_deletions`, before you start the API:

```bash
newest=backups/daily/montelingo-<env>-<newest timestamp>.dump   # the newest dump you have
deploy/compose.sh exec -T postgres psql -U montelingo -d montelingo -c 'truncate account_deletions'
deploy/compose.sh exec -T postgres pg_restore --no-owner --data-only --table=account_deletions -U montelingo -d montelingo < "$newest"
deploy/compose.sh exec -T postgres psql -U montelingo -d montelingo -c 'delete from users where id in (select user_id from account_deletions)'
```

The newest dump's table holds every deletion of the last 28 days, which covers every older dump still kept. Accounts deleted after the newest dump cannot be deleted again this way, and neither can anything else written since.

Hetzner server backups are a second layer, not a replacement: they snapshot the whole disk, including a database that may be mid-write.

## 6. Rotating secrets

Each environment's secrets are its own: rotate them in that environment's folder, with its `deploy/compose.sh`.

| Secret              | Steps                                                                                                                                                                           |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Basic-auth password | New hash into `/opt/montelingo/edge/.env`, then recreate Caddy (section 1, "The edge stack")                                                                                    |
| Resend API key      | In Resend, create a new key with Sending access for the domain, put it in `MONTELINGO_SMTP_PASSWORD`, `deploy/compose.sh up -d api`, send a test reset, then delete the old key |
| Database password   | `deploy/compose.sh exec postgres psql -U montelingo -c "ALTER USER montelingo PASSWORD '<new>'"`, update `.env`, `deploy/compose.sh up -d migrate api`                          |
| Deploy SSH key      | Add the new public key to `authorized_keys`, update `DEPLOY_SSH_KEY`, run a deploy, then remove the old key                                                                     |
| GHCR read token     | `docker login ghcr.io` again with the new token, then revoke the old one                                                                                                        |

## 7. Limits of this setup

- One API process. The rate limiter is in memory (ADR 0004), so the API must not be scaled out until it moves to shared storage.
- Deploys restart containers in place, so there are a few seconds of downtime.
- PostgreSQL runs on the same server. Moving to a managed database means changing `MONTELINGO_DATABASE_URL` and removing the `postgres` service.
- Staging and production share the server's CPU, memory and disk. Staging's containers have memory limits (`*_MEM_LIMIT` in its `.env`), but a load test or a runaway job on staging still slows production down, and a full disk stops both.
- One Caddy serves both domains. Changing the edge stack restarts it for both, and if it is down, both are.
