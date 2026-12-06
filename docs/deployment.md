# Deployment

Staging runs on one Hetzner server with Docker Compose. Caddy terminates TLS and is the only public service. The web reaches the API over the internal Compose network through its same-origin `/api/*` proxy, so the API and PostgreSQL never publish a port.

```text
Internet ──443──▶ caddy ──▶ web:3000 ──internal──▶ api:8000 ──▶ postgres
                                                         └──▶ Resend SMTP (587)
```

| File                                                              | Role                                                                                         |
| ----------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| [`compose.prod.yaml`](../compose.prod.yaml)                       | The stack: GHCR images pinned by `IMAGE_TAG`, a one-shot `migrate` service, log rotation     |
| [`Caddyfile`](../Caddyfile)                                       | TLS, HTTP→HTTPS, HSTS, basic auth (except `/api/v1/health/*`), proxy to `web:3000`           |
| [`.env.production.example`](../.env.production.example)           | Every server setting, with placeholders. The real file is `/opt/montelingo/.env`, mode `600` |
| [`deploy/deploy.sh`](../deploy/deploy.sh)                         | One deploy: pull, migrate, start, wait until healthy                                         |
| [`deploy/compose.sh`](../deploy/compose.sh)                       | `docker compose` on the server with the deployed image tag                                   |
| [`deploy/backup.sh`](../deploy/backup.sh)                         | Nightly `pg_dump` to the Storage Box                                                         |
| [`deploy/purge.sh`](../deploy/purge.sh)                           | Nightly retention job: expired sessions and reset tokens, inactive accounts                  |
| [`.github/workflows/deploy.yml`](../.github/workflows/deploy.yml) | Deploys `main` after the Containers workflow has pushed its images                           |

Secrets live only in `/opt/montelingo/.env` on the server and in the GitHub `staging` environment. They never go into git, an issue, a PR or a chat.

## 1. First-time server setup

The full checklist, including the Hetzner Cloud Firewall, DNS, the email provider and monitoring, is [#77](https://github.com/Montelingo/montelingo/issues/77). The server-side commands:

```bash
# As root: Docker from Docker's repository (https://docs.docker.com/engine/install/ubuntu/), then
adduser --disabled-password --gecos "" deploy
usermod -aG docker deploy
install -d -o deploy -g deploy /opt/montelingo

# As deploy: the GitHub Actions key (public half only)
install -d -m 700 ~/.ssh
echo "ssh-ed25519 AAAA... github-actions-deploy" >> ~/.ssh/authorized_keys
chmod 600 ~/.ssh/authorized_keys

# The settings file, filled in from .env.production.example
cd /opt/montelingo
nano .env && chmod 600 .env
```

Generate the values in `.env` on the server:

- `POSTGRES_PASSWORD`: `openssl rand -hex 32`. Use hex because the password becomes part of the API's database URL.
- `STAGING_BASIC_AUTH_HASH`: `docker run --rm caddy:2.8.4-alpine caddy hash-password`. Put the hash in single quotes, since it contains `$`.

If the GHCR images are private, log the `deploy` user in once with a token that only has `read:packages`:

```bash
docker login ghcr.io -u <github-user>   # paste the token when asked
```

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
2. copies `compose.prod.yaml`, `Caddyfile` and `deploy/` to `/opt/montelingo`,
3. runs `IMAGE_TAG=sha-<commit> deploy/deploy.sh` over SSH, which pulls the images, runs migrations (the `migrate` service runs before the API starts) and waits up to 5 minutes for every service to be healthy,
4. checks `$STAGING_URL/api/v1/health/ready`.

A deploy causes a few seconds of downtime while containers restart.

Migrations must stay backward compatible with the previous release (add columns before using them, drop them a release later), because a rollback does not undo them.

## 3. Rolling back

Run **Actions → Deploy → Run workflow** with the commit SHA of an earlier `main` commit. Its images are already in GHCR. On the server, the previous tag is in `.image-tag.previous.env`:

```bash
cd /opt/montelingo
IMAGE_TAG=$(sed -n 's/^IMAGE_TAG=//p' .image-tag.previous.env) deploy/deploy.sh
```

Images younger than a week stay on the server, so a recent rollback doesn't need to pull.

## 4. Day to day

```bash
/opt/montelingo/deploy/compose.sh ps
/opt/montelingo/deploy/compose.sh logs -f --tail=100 api
/opt/montelingo/deploy/compose.sh restart web
cat /opt/montelingo/.image-tag.env          # what is deployed
```

Smoke test staging from your machine (the health endpoints are open, everything else needs basic auth):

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
/opt/montelingo/deploy/compose.sh logs api | grep email_send_failed
# Only the last N minutes, e.g. right after a test
/opt/montelingo/deploy/compose.sh logs --since 15m api | grep email_send_failed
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
/opt/montelingo/deploy/compose.sh exec -w /workspace/apps/api api python -c "
import asyncio
from app.core.config import get_settings
from app.infrastructure.email import create_email_sender, EmailMessage
asyncio.run(create_email_sender(get_settings()).send(EmailMessage(to='you@example.com', subject='Montelingo SMTP test', text_body='test')))
"
```

## 5. Backups and restore

`deploy/backup.sh` dumps the database in custom format into `/opt/montelingo/backups`, keeps 7 daily and 3 weekly (Sunday) dumps, and mirrors that folder to the Storage Box with `rsync` over SSH (port 23). With Hetzner server backups (7 days) on top, no dump outlives 28 days, which is what the privacy policy promises (ADR 0008). Pruning runs even if that night's dump fails. The Storage Box copies only expire through the nightly `rsync --delete`, so treat a failure mail from cron as urgent. Keep Storage Box snapshots off, delete any manual Hetzner server snapshot within 7 days, and delete the Storage Box folder when the server is decommissioned. The `deploy` user needs an SSH key that the Storage Box accepts.

Cron entry for `deploy` (`crontab -e`):

```cron
MAILTO=ops@example.com
15 3 * * * BACKUP_REMOTE=u123456@u123456.your-storagebox.de:montelingo-backups /opt/montelingo/deploy/backup.sh
45 3 * * * /opt/montelingo/deploy/purge.sh
```

`deploy/purge.sh` is the nightly retention job (ADR 0008). It runs `apps/api/scripts/purge_expired.py` in a one-off API container, which deletes expired sessions, used or expired password reset tokens, and `account_deletions` rows older than 28 days. It also emails a warning to accounts unused for `MONTELINGO_INACTIVE_WARNING_DAYS` (700), and deletes accounts unused for `MONTELINGO_INACTIVE_DELETE_DAYS` (730) whose warning went out at least the difference (30 days) earlier, the same way as deleting an account by hand: cascade, `account_deletions` and the confirmation email. A warning that could not be sent is not recorded, so it is tried again the next night and the deletion waits. It prints counts only, and running it twice deletes nothing more. It runs after the backup, so the night's dump still holds that day's `account_deletions` for a restore.

Restore into a scratch database to check a dump, or into `montelingo` to recover:

```bash
cd /opt/montelingo
dump=backups/daily/montelingo-<timestamp>.dump      # or fetch one from the Storage Box
deploy/compose.sh exec -T postgres createdb -U montelingo restore_test
deploy/compose.sh exec -T postgres pg_restore --no-owner -U montelingo -d restore_test < "$dump"
deploy/compose.sh exec -T postgres psql -U montelingo -d restore_test -c 'select count(*) from users'
deploy/compose.sh exec -T postgres dropdb -U montelingo restore_test
```

To recover the live database, stop the API and web first (`deploy/compose.sh stop api web`), then drop and recreate `montelingo`, restore into it, and redeploy the current tag. The `-U` user is `POSTGRES_USER` from `.env`.

**A restore must not bring deleted accounts back** (ADR 0008). If the dump you restored is not the newest one, delete again every account in the newest dump's `account_deletions`, before you start the API:

```bash
newest=backups/daily/montelingo-<newest timestamp>.dump   # the newest dump you have
deploy/compose.sh exec -T postgres psql -U montelingo -d montelingo -c 'truncate account_deletions'
deploy/compose.sh exec -T postgres pg_restore --no-owner --data-only --table=account_deletions -U montelingo -d montelingo < "$newest"
deploy/compose.sh exec -T postgres psql -U montelingo -d montelingo -c 'delete from users where id in (select user_id from account_deletions)'
```

The newest dump's table holds every deletion of the last 28 days, which covers every older dump still kept. Accounts deleted after the newest dump cannot be deleted again this way, and neither can anything else written since.

Hetzner server backups are a second layer, not a replacement: they snapshot the whole disk, including a database that may be mid-write.

## 6. Rotating secrets

| Secret              | Steps                                                                                                                                                                           |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Basic-auth password | New hash into `.env`, then `deploy/compose.sh up -d caddy`                                                                                                                      |
| Resend API key      | In Resend, create a new key with Sending access for the domain, put it in `MONTELINGO_SMTP_PASSWORD`, `deploy/compose.sh up -d api`, send a test reset, then delete the old key |
| Database password   | `deploy/compose.sh exec postgres psql -U montelingo -c "ALTER USER montelingo PASSWORD '<new>'"`, update `.env`, `deploy/compose.sh up -d migrate api`                          |
| Deploy SSH key      | Add the new public key to `authorized_keys`, update `DEPLOY_SSH_KEY`, run a deploy, then remove the old key                                                                     |
| GHCR read token     | `docker login ghcr.io` again with the new token, then revoke the old one                                                                                                        |

## 7. Limits of this setup

- One API process. The rate limiter is in memory (ADR 0004), so the API must not be scaled out until it moves to shared storage.
- Deploys restart containers in place, so there are a few seconds of downtime.
- PostgreSQL runs on the same server. Moving to a managed database means changing `MONTELINGO_DATABASE_URL` and removing the `postgres` service.
