# EasAlpha operations

How to install, run, test, deploy, back up and restore EasAlpha. Every command here was checked against the code,
the compose files and the workflows on 24 Dec 2026. When this file and the code disagree, the code is right: fix this file.

Contents:

1. [What runs](#1-what-runs)
2. [Prerequisites](#2-prerequisites)
3. [Run it on a developer machine](#3-run-it-on-a-developer-machine)
4. [Tests and checks](#4-tests-and-checks)
5. [The pipeline: from push to live](#5-the-pipeline-from-push-to-live)
6. [Production](#6-production)
7. [Environment variables](#7-environment-variables)
8. [Daily operations](#8-daily-operations)
9. [Backup and restore](#9-backup-and-restore)
10. [Row-Level Security and the health endpoint](#10-row-level-security-and-the-health-endpoint)
11. [Desktop installers and releases](#11-desktop-installers-and-releases)
12. [Shop LAN and printers](#12-shop-lan-and-printers)
13. [Setting up a new server](#13-setting-up-a-new-server)
14. [Known incidents and the rules they left](#14-known-incidents-and-the-rules-they-left)
15. [Troubleshooting](#15-troubleshooting)
16. [Files](#16-files)

Secrets are never written in this file. Where a value is secret, this file names the place it lives.

---

## 1. What runs

| Part | Folder | Port | Built with |
|---|---|---|---|
| API (Rails 8, Puma) | `easalpha-api` | 3001 | Ruby 3.3.4, PostgreSQL 16 |
| Job worker (Solid Queue) | `easalpha-api` (`bin/jobs`) | none | same |
| Web app: public site, admin, till, kitchen, rider, storefront | `easalpha-web` | 3000 | Node 20, pnpm 10.27.0, Next.js 15 |
| WhatsApp gateway (link a phone by QR) | `easalpha-whatsapp` | 3010 | Node 20, npm |
| Desktop POS (Electron, receipt printing, print server) | `easalpha-desktop` | 9977 (print server) | Node 20, pnpm 10.27.0 |
| PostgreSQL 16 | Docker | 5434 on a developer machine, 5432 inside the production stack | |

The API uses four databases on the same PostgreSQL: the main one, and `_queue`, `_cache` and `_cable` beside it
(`easalpha-api/config/database.yml`). In production the main one is `easalpha_production`.

---

## 2. Prerequisites

You need: git, Docker, Ruby 3.3.4, Node 20, pnpm 10 and the Rails master key.

**The master key.** `easalpha-api/config/master.key` is not in git. Copy it from the person who has it. Without it
the API cannot read its credentials. Only on a brand-new project with no data: `cd easalpha-api && bin/rails credentials:edit`
makes a new pair. Never make a new key for a database that already has data: staff PIN lookups, till sync
signatures and sign-in tokens are derived from it.

### Ubuntu 22.04 / 24.04

```bash
sudo apt update && sudo apt install -y git curl build-essential libpq-dev libyaml-dev docker.io docker-compose-v2
sudo usermod -aG docker $USER && newgrp docker
# Ruby 3.3.4 (rbenv)
sudo apt install -y rbenv && rbenv install 3.3.4 && rbenv global 3.3.4 && gem install bundler
# Node 20 + pnpm 10
curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash - && sudo apt install -y nodejs && corepack enable && corepack prepare pnpm@10 --activate
```

### macOS 13+

```bash
xcode-select --install
/bin/bash -c "$(curl -fsSL https://raw.githubusercontent.com/Homebrew/install/HEAD/install.sh)"
brew install rbenv ruby-build libpq libyaml node@20 pnpm
brew install --cask docker          # Docker Desktop; open it once
rbenv install 3.3.4 && rbenv global 3.3.4 && gem install bundler
echo 'export PATH="/opt/homebrew/opt/libpq/bin:$PATH"' >> ~/.zshrc && source ~/.zshrc
```

### For deploys and releases (only the person who deploys)

- The GitHub CLI, signed in: `gh auth login`.
- SSH access to the production server over Tailscale (your machine on the same tailnet).

---

## 3. Run it on a developer machine

### 3.1 One command

```bash
git clone <repo> easalpha && cd easalpha
# put master.key in easalpha-api/config/ first
scripts/dev-up.sh        # PostgreSQL in Docker, API + jobs, WhatsApp gateway, web (production build); prints URLs and logins
scripts/dev-down.sh      # stops web, gateway and API; PostgreSQL keeps running
```

`scripts/dev-up.sh` is safe to run again: anything already listening is left alone. It creates the database
container, runs `bin/rails db:prepare` and `bin/rails db:seed`, installs dependencies when missing, and builds
the web app once. Logs go to `tmp/logs/` (`api.log`, `whatsapp.log`, `web.log`, `web-build.log`).

### 3.2 Step by step, with hot reload

Use this when you change code. Each step is one terminal.

**Database container.** First time:

```bash
docker run -d --name easalpha-pg -p 5434:5432 -e POSTGRES_PASSWORD=postgres postgres:16
```

Every time after that:

```bash
docker start easalpha-pg
```

The API expects `localhost:5434`, user `postgres`, password `postgres` (defaults in `config/database.yml`;
override with `PGHOST`, `PGPORT`, `PGUSER`, `PGPASSWORD`).

**API, first time only.**

```bash
cd easalpha-api
bundle install
bin/rails db:create db:migrate db:seed
RAILS_ENV=test bin/rails db:create db:schema:load
```

**API and job worker.**

```bash
cd easalpha-api && bin/dev          # API on 3001 plus the job worker
```

`bin/dev` uses foreman with `Procfile.dev` when foreman is installed. Otherwise it starts `bin/jobs` in the
background and the API in the foreground. To run them apart: `bin/rails s -p 3001` and `bin/jobs`.
Recurring jobs are listed in `easalpha-api/config/recurring.yml`. `KitchenTimerJob` runs every minute (`FLOWS.md` 3.1).

**Web app.**

```bash
cd easalpha-web && pnpm install
cd easalpha-web && NEXT_PUBLIC_API_URL=http://localhost:3001/api/v1 pnpm dev      # web on 3000
```

**WhatsApp gateway (optional).**

```bash
cd easalpha-whatsapp && npm install && WHATSAPP_GATEWAY_TOKEN=<any string> EASALPHA_API_URL=http://localhost:3001 npm start      # port 3010
```

The token is required: without one the gateway refuses every request. `EASALPHA_API_URL` is where the gateway
reports delivered, read and STOP; leave it out and those are not reported.

Start the API with the same token so the two can talk:
`WHATSAPP_GATEWAY_URL=http://localhost:3010 WHATSAPP_GATEWAY_TOKEN=<the same string> bin/dev`.
(`scripts/dev-up.sh` does this for you with a fixed development token.) Then in the admin panel open Settings,
WhatsApp, Connect a phone, press Start pairing and scan the QR with WhatsApp (Linked devices, Link a device). The
code stops after about two and a half minutes if nobody scans it; press Start pairing again for a new one. The
linked session is kept in `easalpha-whatsapp/sessions/`.

Login and invitation codes go out from EasAlpha's own phone, linked the same way in the super panel
(`/super/settings`). Outside production the code is also returned in the answer (`dev_code`), so nothing has to be
linked to sign in locally.

To test sending without messaging real numbers, start the API **without** `WHATSAPP_GATEWAY_URL`. Messages are
then saved as "logged" and nothing leaves the machine. Settings, WhatsApp, Send Logs shows them.

**Desktop app (optional).** Needs the web app running.

```bash
cd easalpha-desktop
pnpm install
pnpm start          # compiles TypeScript to dist/ and launches Electron
```

The app opens `<webUrl>/setup`. `webUrl` defaults to `https://easalpha.com` (`DEFAULT_SETTINGS` in
`easalpha-desktop/src/types.ts`), so on a developer machine set it once to `http://localhost:3000`: EasAlpha menu,
Printers (Ctrl+Shift+P). The setting is stored in `settings.json` in the Electron user-data folder
(Linux `~/.config/easalpha-desktop/settings.json`, Windows `%APPDATA%\easalpha-desktop\settings.json`).

If `pnpm start` prints `bad option: --...`, the shell has `ELECTRON_RUN_AS_NODE=1` set (some editor terminals do
this). Run `env -u ELECTRON_RUN_AS_NODE pnpm start`.

### 3.3 Local addresses

| What | Address |
|---|---|
| Public site | http://localhost:3000 |
| Admin panel | http://localhost:3000/login |
| Platform admin (super admin) | http://localhost:3000/super |
| Set up a device (till, kitchen, tablet, rider, token, queue, canteen kiosk) | http://localhost:3000/setup |
| Till | http://localhost:3000/pos |
| Kitchen display | http://localhost:3000/kitchen |
| Rider app | http://localhost:3000/rider |
| Canteen kiosk, canteen counter | http://localhost:3000/canteen, http://localhost:3000/canteen/serve |
| Storefront of the demo business | http://localhost:3000/store/demo-cafe |
| API | http://localhost:3001/api/v1 |
| API health | http://localhost:3001/api/v1/health |
| WhatsApp gateway | http://localhost:3010 |
| Desktop print server | http://localhost:9977/health |

### 3.4 Seed data and demo logins (development only)

`bin/rails db:seed` creates the plans and the shared WhatsApp templates in every environment. In development it
also creates the demo business "Demo Cafe" with stock, a recipe and suppliers. These logins exist
only on a developer machine. They are written in `easalpha-api/db/seeds.rb`.

| What | Value |
|---|---|
| Owner login | demo@easalpha.com / password123 |
| Manager login | manager@easalpha.com / password123, PIN 9999 |
| Cashier | PIN 1111 |
| Waiters (only after `bin/rails demo:rich`) | Usman Tariq PIN 4444, Zeeshan Haider PIN 5555 |
| Till pairing code | 123456 |
| Kitchen screen pairing code | 654321 |
| Local super admin | created by the seed in development; see the top of `db/seeds.rb` |

`CREDENTIALS.md` at the repo root (it **is** committed) lists the same local logins and URLs. It must never hold
a production value.

Notes:

- `scripts/dev-up.sh` also prints a kitchen PIN 3333 and a rider PIN 2222. The seed does not create those two
  staff. Add them in Admin, Staff, or use `/setup` and set a PIN on the ready screen.
- Pairing codes made in Admin, Settings, Devices are one use each. The quickest way to set a machine up is
  `/setup`: sign in as the owner or manager, pick what the machine is, name it, press Open. To change a
  machine's role later open `/setup?again=1`.

**Rich demo data** (30 days of orders, stock, payroll). Runs once; a second run is skipped.

```bash
cd easalpha-api && bin/rails demo:rich          # DEMO_SLUG (default demo-cafe), DAYS (default 30)
```

**Demo pictures** (logo, cover, one picture per category and product; needs Python with Pillow).

```bash
python3 scripts/demo-images.py http://localhost:3001/api/v1 demo@easalpha.com password123
# flags: --only-missing keeps pictures already set; --pictures-only leaves logo, favicon and cover alone
```

**Start again with an empty local database.**

```bash
cd easalpha-api && bin/rails db:drop db:create db:migrate db:seed
```

### 3.5 Development environment variables for the API

All optional in development.

| Name | Purpose |
|---|---|
| `PGHOST`, `PGPORT`, `PGUSER`, `PGPASSWORD` | database connection; defaults `localhost`, `5434`, `postgres`, `postgres` |
| `PORT` | API port for `bin/dev`; default 3001 |
| `CORS_ORIGINS` | the web app's origin(s) |
| `WHATSAPP_GATEWAY_URL`, `WHATSAPP_GATEWAY_TOKEN` | the QR gateway; unset means messages are only logged |
| `EASALPHA_API_URL` | read by the gateway, not the API: where it reports delivered, read and STOP (`http://localhost:3001`) |
| `WHATSAPP_ACCESS_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_VERIFY_TOKEN`, `WHATSAPP_APP_SECRET` | Meta WhatsApp Cloud API, instead of a linked phone |
| `TAX_FBR_URL` | tax authority endpoint used by the FBR adapter |
| `PADDLE_WEBHOOK_SECRET` | Paddle webhooks are refused (503) without it |
| `BILLING_JAZZCASH`, `BILLING_EASYPAISA`, `BILLING_BANK` | payment details shown on the billing page |
| `EASALPHA_APP_DB_PASSWORD` | connect as the `easalpha_app` role so Row-Level Security applies (section 10) |
| `EASALPHA_QR_BASE_URL` | host printed on QR table cards; default is the web app's `PUBLIC_URL` |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` | fixed Web Push keys; blank means generated and stored |

---

## 4. Tests and checks

Run these before every push. CI runs the same commands and a red CI run stops the deploy.

### 4.1 API (`easalpha-api`)

```bash
cd easalpha-api
bundle exec rspec                     # request and model specs, tenant isolation on every resource
bundle exec rubocop                   # style
bundle exec brakeman -q --no-pager    # security scan
```

The test database must exist first: `RAILS_ENV=test bin/rails db:create db:schema:load`. The PostgreSQL
container must be running.

### 4.2 Web (`easalpha-web`)

```bash
cd easalpha-web
pnpm lint          # eslint
pnpm typecheck     # tsc --noEmit -p .
pnpm test          # vitest run
```

`pnpm test:watch` reruns tests as you edit. `pnpm audit:contrast` runs the colour contrast audit
(`scripts/audit-contrast.mjs` inside `easalpha-web`). `pnpm build` must also pass before a deploy can work.

### 4.3 Desktop (`easalpha-desktop`)

```bash
cd easalpha-desktop && pnpm test      # builds, then node --test dist/
```

### 4.4 WhatsApp gateway (`easalpha-whatsapp`)

```bash
cd easalpha-whatsapp && npm test      # node --test: gateway.test.js and server.test.js
```

The tests drive the sessions with a stand-in for WhatsApp, on a free port with an empty sessions folder. They need no
phone and no network, and they never touch `sessions/`.

### 4.5 Checks against a running system (not run by CI)

Start the system first (section 3).

```bash
scripts/smoke/phase1.sh http://localhost:3001     # curl checks: signup to day close
scripts/smoke/phase2.sh http://localhost:3001     # curl checks: stock, purchasing, delivery, finance, payroll and more
node scripts/e2e-web.mjs                          # full browser gate (Playwright, needs Chrome)
node scripts/manual-api-check.mjs <folder>        # walks API flows on the demo data, writes bill PDFs to the folder
node scripts/touch-check.mjs <label>              # drives the till with touch on three tablet sizes
node scripts/canteen-walkthrough.mjs              # canteen flow in a browser, screenshots in tmp/canteen-shots/
scripts/whatsapp-e2e.sh                           # WhatsApp sending end to end, without a phone (starts its own processes)
```

- The browser scripts need Playwright: run `npm i playwright` once inside `scripts/`.
- `scripts/e2e-web.mjs` reads `API` and `WEB` from the environment (defaults `http://localhost:3001/api/v1` and
  `http://localhost:3000`). It leaves "E2E" records behind. They are safe to delete.
- Run browser checks against the production build (`scripts/dev-up.sh`), not beside `pnpm dev`.
- `scripts/whatsapp-e2e.sh` is the one check here that needs the local system stopped (`scripts/dev-down.sh`), with
  PostgreSQL still up. It starts the API as the `easalpha_app` role (row security on, as on the live server), a job
  worker for the `messages` queue and the real gateway code with a stand-in for WhatsApp, on ports 3011, 3978 and
  3979. Then it follows a message from Manual Send through the queue to the gateway and the delivered and read
  reports back, a dropped connection, a bulk send, STOP, and a login code through EasAlpha's own phone only: 24
  checks, about two minutes. Nothing leaves the machine, and its numbers begin with +999, a country code nobody has.
  It refuses to start beside another job worker, which would take the messages first. It leaves one
  "E2E WhatsApp Test" customer, its messages and a few audit rows behind each time. Run it after any change to
  `app/services/whatsapp`, `WhatsappDeliveryJob`, the row security policies or `easalpha-whatsapp/gateway.js`.

### 4.6 What CI runs (`.github/workflows/ci.yml`)

Runs on every push to `main` or `master` and on every pull request. Four jobs:

| Job | Runner | Steps |
|---|---|---|
| `api` | `ubuntu-24.04`, with a `postgres:16` service on port 5434 | `bin/rails db:create db:schema:load`, `bundle exec rspec`, `bundle exec rubocop`, `bundle exec brakeman -q --no-pager` |
| `web` | `ubuntu-latest`, Node 20, pnpm 10.27.0 | `pnpm install --frozen-lockfile`, `pnpm lint`, `pnpm typecheck`, `pnpm test` |
| `desktop` | `ubuntu-latest`, Node 20, pnpm 10.27.0 | `pnpm install --frozen-lockfile`, `pnpm test` |
| `whatsapp` | `ubuntu-latest`, Node 20, npm | `npm ci`, `npm test` |

The `api` job is pinned to `ubuntu-24.04` on purpose: `ubuntu-latest` moved to a release with no Ruby 3.3.4
build and every run failed at setup. Change the runner only together with `easalpha-api/.ruby-version`.

---

## 5. The pipeline: from push to live

```
git push (main) -> ci.yml (tests) -> images.yml (4 images -> ghcr.io) -> deploy.yml
deploy.yml: join the tailnet as tag:ci -> SSH to the server -> copy deploy/ -> pull images -> docker compose up -d
            -> wait for /api/v1/health -> reload Caddy -> remove old images
```

A push to `main` is a deploy. Nothing else is needed:

```bash
git push
```

Deploy outside shop hours where you can: 3 pm to 5 pm Pakistan time is the agreed window.

### 5.1 The four workflows

| Workflow | Starts when | What it does |
|---|---|---|
| `ci` (`ci.yml`) | push to `main`/`master`, any pull request | the tests in 4.6 |
| `images` (`images.yml`) | when `ci` **finishes** on `main`/`master` (builds only if it passed); any `v*` tag; by hand | builds four images and pushes them to `ghcr.io/<owner>/easalpha-api`, `-web`, `-whatsapp`, `-umami`, tagged `latest`, the git tag and the 7-character commit SHA; then calls `deploy` with that commit |
| `deploy` (`deploy.yml`) | called by `images`; by hand | puts that release on the server (steps below) |
| `desktop` (`desktop.yml`) | push to `main`/`master` that touches `easalpha-desktop/**`; any `v*` tag; by hand | builds the Linux, Windows and macOS installers; on a `v*` tag or a manual run also publishes them to the Download page (section 11) |

Tags and manual runs of `images` build directly, without waiting for `ci`.

The web image has the API address baked in at build time from the repository variable `API_PUBLIC_URL`. The
Umami image is built from Umami's own repository at a pinned tag (`v3.4.0`) with `BASE_PATH=/stats`.

### 5.2 What `deploy` does, in order

1. Checks out only `deploy/` at the release's commit. A rollback uses that release's compose files too.
2. Joins the tailnet as an ephemeral `tag:ci` machine (when `TS_OAUTH_CLIENT_ID` is set).
3. Writes the SSH key and the server's host keys (`DEPLOY_KNOWN_HOSTS`). Any other host key is refused.
4. Copies `deploy/` to `DEPLOY_PATH` with rsync. It never copies `.env`, `.env.example` or `downloads/`.
5. Logs the server into ghcr.io with the run's own token, sent over stdin.
6. Pulls the new images (3 tries, 15 minutes each). The server's `.env` still names the running images, so a
   stalled pull changes nothing.
7. Writes `IMAGE_REPO` and `IMAGE_TAG` into the server's `.env`, then `docker compose up -d --remove-orphans`.
8. Waits up to 5 minutes for `http://localhost:3001/api/v1/health` inside the `api` container. On failure it
   prints the last 100 API log lines and fails.
9. Reloads Caddy so a changed Caddyfile applies. A Caddyfile Caddy refuses leaves the old one serving.
10. Removes EasAlpha images older than this release and the previous one, then prunes dangling images.

The job has a 60 minute limit and only one deploy runs at a time. With no `DEPLOY_HOST` secret the images are
built and nothing is deployed.

Migrations, seeds and the Row-Level Security policies run when the `api` container starts (`bin/start api` runs
`bin/rails db:prepare`, `bin/rails db:seed`, `bin/rails db:rls`, then Puma). There is no separate migrate step.

### 5.3 See whether a deploy finished

```bash
gh run list --limit 5                 # ci, images and desktop runs, newest first
gh run watch                          # follow the run in progress
gh run view <run id> --log-failed     # why a run failed
```

Or open Actions on GitHub. The deploy is a job named `deploy` inside the `images` run. Expect about 15 minutes
from push to live.

Then check the live site. **Check both**: the deploy only tests the API, so a broken web container still shows
a green run.

```bash
curl -s https://api.easalpha.com/api/v1/health        # {"status":"ok",...,"rls":true}
curl -sI https://easalpha.com | head -n 1             # HTTP/2 200
```

On the server, the release that is running:

```bash
cd ~/easalpha && grep '^IMAGE_TAG=' .env && docker compose ps
```

### 5.4 Redeploy or roll back by hand

No rebuild. The release's images must still be on ghcr.io (it keeps them all).

```bash
gh workflow run deploy --ref main                    # the head of main again
gh workflow run deploy --ref main -f tag=<sha>       # an earlier commit: its images and its deploy/ files (7 characters or more)
```

Or on GitHub: Actions, deploy, Run workflow.

Fast rollback on the server itself (the previous release's images are still there):

```bash
cd ~/easalpha
nano .env                 # set IMAGE_TAG=<previous 7-character sha>
docker compose up -d
```

A rollback does not undo a database migration. If the newer release migrated the schema in a way the older code
cannot read, fix forward instead.

### 5.5 GitHub secrets and variables

Settings, Secrets and variables, Actions. `scripts/github-setup.sh` sets them all (section 13.5).

| Kind | Name | Value | Used by |
|---|---|---|---|
| secret | `DEPLOY_HOST` | the server's tailnet address | `deploy`, `desktop` publish job |
| secret | `DEPLOY_USER` | `ubuntu-host` | same |
| secret | `DEPLOY_SSH_KEY` | the private deploy key (`~/.ssh/easalpha_deploy` on the deployer's laptop) | same |
| secret | `DEPLOY_KNOWN_HOSTS` | the server's host keys, one line each: `<address> ssh-ed25519 AAAA...`. Unset means trust whatever answers, with a warning in the log | same |
| secret | `TS_OAUTH_CLIENT_ID`, `TS_OAUTH_SECRET` | Tailscale OAuth client, scope Auth Keys (write), tag `tag:ci`. Unset means connect without the tailnet | same |
| secret | `DEPLOY_PATH` | `/home/ubuntu-host/easalpha` (default `~/easalpha`) | `deploy` |
| secret | `DEPLOY_DOWNLOADS_PATH` | `/home/ubuntu-host/easalpha/downloads` | `desktop` publish job |
| variable | `API_PUBLIC_URL` | `https://api.easalpha.com` | baked into the web image |
| variable | `PUBLIC_URL` | `https://easalpha.com` | update feed of the desktop installers |
| variable | `ANALYTICS_PROVIDER`, `ANALYTICS_ID` | optional; production sets these in the server `.env` instead | `images` |

`DEPLOY_KNOWN_HOSTS` by hand, read from the server itself:

```bash
ssh ubuntu-host@100.87.45.11 'cat /etc/ssh/ssh_host_*_key.pub' | awk '{print "100.87.45.11", $1, $2}'
```

---

## 6. Production

### 6.1 The server

| Item | Value |
|---|---|
| Name | `ubuntu-host`, Ubuntu 24.04, a Hyper-V virtual machine on an office network behind NAT |
| Reach it | only over Tailscale: `ssh ubuntu-host@100.87.45.11` |
| App folder | `~/easalpha` (`/home/ubuntu-host/easalpha`) |
| What is in it | `.env`, the compose files, `caddy-tunnel/`, `downloads/`, `backups/`, `backup.sh` |
| Clock | UTC |
| Public addresses | https://easalpha.com, https://www.easalpha.com, https://api.easalpha.com |

Nothing on the server listens on the internet. No port is published, and no router or firewall change is
needed. Visitors come in through a Cloudflare Tunnel. Deploys come in over Tailscale.

The files in `~/easalpha` are copied from `deploy/` by every deploy. Do not edit them on the server: change
them in the repository and push. The only file you edit on the server is `.env`.

### 6.2 The picture

```
GitHub (push to main)                          ubuntu-host (Docker)
  ci.yml       tests                             cloudflared  -- dials out -->  Cloudflare (easalpha.com, www, api)
  images.yml   build 4 images -> ghcr.io           caddy:80  (inside the stack, no port published)
  deploy.yml   tailnet -> ssh -> pull -> up          easalpha.com, www   ->  web:3000   (Next.js)
  desktop.yml  installers -> ~/easalpha/downloads     api.easalpha.com    ->  api:3001   (Rails API, WebSockets on /cable)
```

### 6.3 Services in the compose project

One compose project. `COMPOSE_FILE` in `.env` lists the files, so a plain `docker compose ...` in `~/easalpha`
uses all three: `docker-compose.yml:docker-compose.images.yml:docker-compose.tunnel.yml`.

| Service | Image | What it does | Notes |
|---|---|---|---|
| `db` | `postgres:16` | PostgreSQL | volume `pgdata`; healthcheck `pg_isready -U postgres` |
| `volume-owner` | `alpine:3.20` | one-shot: `chown -R 1000:1000` on the `storage` and `wasessions` volumes | exits 0 at every `up`; `api`, `jobs` and `whatsapp` wait for it |
| `api` | `<IMAGE_REPO>-api:<IMAGE_TAG>` | `bin/start api`: migrations, seeds, RLS policies, then Puma on 3001 | volume `storage` at `/rails/storage`; runs as uid 1000 |
| `jobs` | `<IMAGE_REPO>-api:<IMAGE_TAG>` | `bin/start jobs`: the Solid Queue worker and scheduler | same environment as `api` |
| `web` | `<IMAGE_REPO>-web:<IMAGE_TAG>` | Next.js on 3000 | `./downloads` mounted read-only at `/app/public/downloads` |
| `whatsapp` | `<IMAGE_REPO>-whatsapp:<IMAGE_TAG>` | the QR gateway on 3010, reached by the API as `http://whatsapp:3010`; it reports back to the API at `http://api:3001` | volume `wasessions` at `/app/sessions` |
| `backup` | `postgres:16` | nightly backup loop (`backup.sh`) | writes to `./backups` (section 9) |
| `umami-db-init` | `postgres:16` | one-shot: creates the `umami` database once | exits 0 |
| `umami` | `<IMAGE_REPO>-umami:<IMAGE_TAG>` | self-hosted analytics, served at `/stats` through the web container | its own `umami` database in the same PostgreSQL |
| `cloudflared` | `cloudflare/cloudflared:2026.11.2` | the tunnel: `tunnel --no-autoupdate --protocol http2 run` | needs `TUNNEL_TOKEN` |
| `caddy` | `caddy:2.10-alpine` | plain HTTP on `caddy:80`, proxies to `web:3000` and `api:3001` | config folder `./caddy-tunnel` mounted at `/etc/caddy` |

Volumes (their Docker names carry the project prefix): `easalpha_pgdata`, `easalpha_storage` (uploads, logos,
bill PDFs), `easalpha_wasessions` (the linked WhatsApp phone), `easalpha_caddy_data`, `easalpha_caddy_config`.

Healthy state: `docker compose ps` shows `cloudflared`, `caddy`, `db`, `api`, `jobs`, `web`, `whatsapp`,
`backup` and `umami` Up. `docker compose ps -a` also shows `volume-owner` and `umami-db-init` as Exited (0).

Used alone, `docker-compose.yml` builds from source and publishes ports 3000 and 3001. The tunnel overlay
removes both published ports. The images overlay replaces every build with a ghcr.io image.

### 6.4 Cloudflare Tunnel

- The tunnel is named `easalpha` in Cloudflare (Zero Trust, Networks, Tunnels).
- It has three public hostnames, each with service type **HTTP** and URL **caddy:80**: `easalpha.com`,
  `www.easalpha.com`, `api.easalpha.com`. Cloudflare makes the DNS records itself.
- Its token is `TUNNEL_TOKEN` in the server `.env`. Every `docker compose` command refuses to run while that
  line is empty.
- Cloudflare holds the certificates. Caddy inside the stack speaks plain HTTP.
- `--protocol http2` is deliberate. On the office network the default QUIC connections registered and died
  within seconds, and the whole site answered 530. Do not remove the flag.
- The cloudflared image is pinned to a version on purpose. Do not change it to `latest`.

Check the tunnel:

```bash
docker compose logs cloudflared | grep -i 'registered tunnel connection'     # four lines once the tunnel is up
```

In Cloudflare the tunnel shows **Healthy**.

To rotate the token: Cloudflare, the tunnel, Rotate token. Put the new value in `.env` as `TUNNEL_TOKEN`, then
`docker compose up -d cloudflared`.

### 6.5 Caddy

`deploy/caddy-tunnel/Caddyfile` is the whole configuration:

- `easalpha.com` and `www.easalpha.com` go to `web:3000`.
- `api.easalpha.com` goes to `api:3001` with a 25 MB request body limit.
- The customer's real address comes from Cloudflare's `CF-Connecting-IP` header and is passed on as
  `X-Forwarded-For`. The API's rate limits, audit log and sign-in records read it.

A change to the Caddyfile is a push: every deploy copies it and reloads Caddy. By hand:

```bash
docker compose exec caddy caddy reload --config /etc/caddy/Caddyfile
```

### 6.6 Tailscale

- The deploy job joins the tailnet as `tag:ci` through an OAuth client, for the length of the job.
- The deploy uses the server's normal OpenSSH over the tailnet address. **Keep Tailscale SSH off on the server**
  (`tailscale up` without `--ssh`). Tailscale SSH does not admit `tag:ci` and takes over port 22.
- Key expiry is disabled for `ubuntu-host` in the Tailscale admin console (Machines, the menu, Disable key
  expiry). If it is ever switched back on, the server drops off the tailnet after 180 days and deploys fail.
  The site itself keeps working through the tunnel.

### 6.7 Analytics (Umami at easalpha.com/stats)

The web container proxies `/stats` to the `umami` service (`rewrites()` in `easalpha-web/next.config.ts`,
`UMAMI_INTERNAL_URL`). The dashboard is https://easalpha.com/stats, the tracker is `/stats/script.js`, the
collector is `/stats/api/send`. It sets no cookies.

- Login: user `admin`. The password is in the server `.env` as `UMAMI_ADMIN_PASSWORD` (nothing reads that line
  but you). A fresh Umami starts with a well-known default password: change it at the first login, because
  anyone can reach `/stats`.
- The website id: Umami, Settings, Websites, Add website (name EasAlpha, domain easalpha.com). Copy the Website
  ID into `.env` as `ANALYTICS_ID`, then `docker compose up -d web`.

### 6.8 Accounts on production

| What | Where |
|---|---|
| Platform admin | https://easalpha.com/super. Login is `SUPER_ADMIN_EMAIL` and `SUPER_ADMIN_PASSWORD` in the server `.env`. The `.env` value only matters until the account exists: change the password after the first login |
| A new business | https://easalpha.com/signup |
| Demo restaurant for client demos | "Demo Cafe", owner `demo@easalpha.com`. The password is the `DEMO_PASSWORD` given when it was seeded: it is in the owner's password manager, not in this repository. Manager PIN 9999, cashier PIN 1111, till pairing code 123456, kitchen screen pairing code 654321. Storefront: https://easalpha.com/store/demo-cafe |

Do not put real customers on the demo restaurant. Seeding and resetting it: section 8.6.

---

## 7. Environment variables

All of these are set in `~/easalpha/.env` on the server (mode 600, never in git). The template is
`deploy/.env.example`. `scripts/server-env.sh` writes a new one with fresh secrets. Keep a copy in a password
manager: the server holds the only other copy.

**Rule: a comment goes on its own line, never after a value.** Docker Compose reads `NAME=   # text` as the
value `# text`.

After changing `.env`, apply it with `docker compose up -d` (or name the service: `docker compose up -d api jobs`).
`docker compose restart` does **not** re-read `.env`.

### 7.1 Required

| Name | Purpose | Set by |
|---|---|---|
| `COMPOSE_FILE` | which compose files to use. Production: `docker-compose.yml:docker-compose.images.yml:docker-compose.tunnel.yml` | `scripts/server-env.sh` |
| `IMAGE_REPO`, `IMAGE_TAG` | which images run: `ghcr.io/<owner>/easalpha` and the 7-character commit SHA | rewritten by every deploy |
| `TUNNEL_TOKEN` | the Cloudflare tunnel's token | by hand, from Cloudflare |
| `PUBLIC_URL` | where the web app is served: `https://easalpha.com`. Also used for CORS, mail links and push links | `scripts/server-env.sh` |
| `API_PUBLIC_URL` | where the API is served: `https://api.easalpha.com` | `scripts/server-env.sh` |
| `POSTGRES_PASSWORD` | the database owner's password | generated |
| `RAILS_MASTER_KEY` | contents of `easalpha-api/config/master.key`. Keep the same one whenever old data is restored | copied by `scripts/server-env.sh` |
| `WHATSAPP_GATEWAY_TOKEN` | shared secret between the API and the WhatsApp gateway. Without it the gateway refuses every request | generated |
| `SUPER_ADMIN_EMAIL`, `SUPER_ADMIN_PASSWORD` | the first platform admin, created on first start if missing | `scripts/server-env.sh` |
| `UMAMI_APP_SECRET` | Umami's secret (`openssl rand -hex 32`) | generated |
| `EASALPHA_APP_DB_PASSWORD` | password of the `easalpha_app` database role. Set means Row-Level Security applies (section 10) | by hand (`openssl rand -hex 24`) |

### 7.2 Optional

| Name | Purpose | Default when empty |
|---|---|---|
| `FORCE_SSL` | `false` only on a plain-HTTP LAN install with no proxy | `true` |
| `RAILS_MAX_THREADS` | Puma threads and database pool | 5 |
| `SMTP_ADDRESS`, `SMTP_PORT`, `SMTP_USERNAME`, `SMTP_PASSWORD`, `SMTP_AUTHENTICATION` | outgoing mail (welcome email at signup, scheduled reports) | no mail is sent; port 587, `plain` |
| `MAIL_FROM`, `SUPPORT_EMAIL` | sender and support address | `EasAlpha <no-reply@easalpha.com>`, `hello@easalpha.com` |
| `PADDLE_WEBHOOK_SECRET` | Paddle, Notifications, the endpoint's secret | Paddle webhooks answer 503 |
| `SENTRY_DSN` | the API reports exceptions to Sentry | off |
| `ANALYTICS_PROVIDER`, `ANALYTICS_SRC`, `ANALYTICS_ID` | public-site analytics. Production: `umami`, `/stats/script.js`, the Umami website id | no tracker is loaded |
| `UMAMI_ADMIN_PASSWORD` | a note of Umami's admin password; nothing reads it | |
| `BACKUP_DIR` | folder on the server for backups | `./backups` |
| `BACKUP_KEEP_DAYS` | days of backups kept | 14 |
| `BACKUP_AT` | time of the nightly backup, in the backup container's `TZ` | `03:30` |
| `TZ` | time zone of the backup container | `Asia/Karachi` |
| `BACKUP_COPY_CMD` | runs inside the backup container after each backup. It cannot copy off the server (no rclone, rsync, ssh or curl there): use the host cron in section 9.2 | none |
| `DATABASE_NAME` | main database name | `easalpha_production` |
| `WHATSAPP_ACCESS_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_VERIFY_TOKEN`, `WHATSAPP_APP_SECRET` | Meta WhatsApp Cloud API. Leave blank when a phone is linked by QR | unset verify token means the verify endpoint answers 403 |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` | fixed Web Push keys. Needed only with several API servers | generated and stored |
| `PROXY_NETWORK` | Docker network of another TLS proxy. Read only by `docker-compose.proxy.yml` | |

Set by the compose file itself, not by you: `RAILS_ENV=production`, `PGHOST=db`, `PGPORT=5432`, `PGUSER=postgres`,
`CORS_ORIGINS` (from `PUBLIC_URL`), `WHATSAPP_GATEWAY_URL=http://whatsapp:3010`, `UMAMI_INTERNAL_URL=http://umami:3000`,
and for the gateway `PORT=3010` and `EASALPHA_API_URL=http://api:3001`.

Baked into the web image at build time, not read at run time: `NEXT_PUBLIC_API_URL` (`<API_PUBLIC_URL>/api/v1`)
and `NEXT_PUBLIC_CABLE_URL` (`<API_PUBLIC_URL>/cable`). Changing the API address means rebuilding the web image.

---

## 8. Daily operations

All commands run on the server, in the app folder:

```bash
ssh ubuntu-host@100.87.45.11
cd ~/easalpha
```

### 8.1 Status and logs

```bash
docker compose ps                          # every service and its state
docker compose ps -a                       # also the one-shot services (Exited (0) is correct)
docker compose logs -f api                 # follow; or jobs, web, whatsapp, db, caddy, cloudflared, backup, umami
docker compose logs --tail=200 api         # the last 200 lines
docker stats                               # memory and CPU per container
curl -s https://api.easalpha.com/api/v1/health
```

Container log files are capped at 10 MB x 3 per container (`deploy/server-setup.sh`).

### 8.2 Restart

```bash
docker compose restart api                 # restart one service with the same settings
docker compose up -d                       # apply a changed .env or compose file to every service
docker compose up -d api jobs              # apply a changed .env to the API and the worker
docker compose restart web                 # after copying a file into downloads/ by hand
```

Every container has `restart: unless-stopped`, so the stack comes back by itself after a reboot.

### 8.3 Migrations

Migrations run by themselves at every start of the `api` container, before Puma listens. To run one by hand:

```bash
docker compose exec api bin/rails db:migrate:status
docker compose exec api bin/rails db:migrate
```

`docker compose exec api ...` connects as `postgres`, the database owner (the compose environment), even when
the running server uses the `easalpha_app` role.

### 8.4 Rails console and rake tasks

```bash
docker compose exec api bin/rails console          # production console, as the database owner
docker compose exec api bin/rails db:rls           # re-apply the Row-Level Security policies
docker compose exec api bin/rails audit:redact     # replace secrets kept in older audit rows with [redacted]
```

Work that crosses businesses must run inside `Tenancy::Context.unscoped { ... }`.

**Data repair tasks.** Each is a dry run unless `DRY_RUN=0`: it prints what it would do and writes nothing.
Each is safe to run twice. Take a backup first (`docker compose run --rm backup now`), run the dry run, read
it, then apply. `SLUG=<business slug>` limits a task to one business.

```bash
docker compose exec api bin/rails finance:backfill_khata_refunds                 # dry run
docker compose exec -e DRY_RUN=0 api bin/rails finance:backfill_khata_refunds    # write
docker compose exec api bin/rails finance:backfill_supplier_openings             # then DRY_RUN=0
docker compose exec api bin/rails finance:reclass_internal_methods               # then DRY_RUN=0
docker compose exec api bin/rails orders:repair_part_refunds                     # then DRY_RUN=0
docker compose exec api bin/rails finance:backfill_rider_float                   # dry run
docker compose exec -e DRY_RUN=0 api bin/rails finance:backfill_rider_float      # write
docker compose exec -e SLUG=<business slug> api bin/rails finance:backfill_rider_float   # one business, dry run
```

| Task | What it corrects |
|---|---|
| `finance:backfill_khata_refunds` | refunds to a customer account made before 6 Nov 2026 that posted no voucher |
| `finance:backfill_supplier_openings` | supplier opening balances that never reached the journal |
| `finance:reclass_internal_methods` | the canteen's "Company subsidy" and "Salary deduction" methods that held money under Cash at Bank |
| `orders:repair_part_refunds` | orders part-refunded before 7 Nov 2026 that still read "Partial" with a balance due |
| `finance:backfill_rider_float` | rider float spends and adjustments made before the 29 Dec 2026 fix, which posted no voucher, so Petty Cash (1030) is overstated by them |
| `finance:rebook_import_openings` | opening stock that an items import made before 29 Dec 2026 posted as an Adjustment, which read as profit. Posts a voucher from Waste and Spoilage (5200) to Owner's Capital (3010) on the import's own day and makes the document an Opening Balance with the next number of that type (the voucher reads "OPB-000002 (was ADJ-000001)"; an Adjustment number is left unused). Stock quantities, values and ledger rows are not touched |
| `orders:repair_order_times` | orders stamped with the time of the order before them (till bug fixed 29 Dec 2026). Sets the time the server received the order. Only orders rung up online at a till, with a stamp more than ten minutes early. The business day, day number, reports and books are not changed; orders that sit on the day before their real time are listed and not moved |
| `finance:rebook_late_sales` | orders paid on a later business day before the 30 Dec 2026 fix, whose income was booked on the day of the payment. Two vouchers per payment move it to the order's day through Unpaid Orders (1110). Locked days are listed and left |
| `orders:repair_offline_times` | orders taken offline before the 30 Dec 2026 fix, which carry the time they were sent. Sets the time they were punched and paid on the till. The business day, number and books are not changed |
| `customers:share_split_orders` | spend, order count and points of people who shared a split bill before 31 Dec 2026, all of which went to the order's own customer. Balances, books and stock are not touched |
| `customers:backfill_old_names` | customers renamed before old names were kept (30 Dec 2026). Reads the audit log; fills only customers with no old name yet |

On a database created after those dates the dry runs print nothing.

`finance:backfill_rider_float` must be run once on the live server after the deploy of the 29 Dec 2026 review. Two
things to read in its dry run before applying it. It dates each voucher to the business day of the old spend or
adjustment, locked days included, so the profit of those past days changes by those spends. And a spend that was
voided before the fix never gave the rider's float back, so its money is booked as short (debit 5195 Cash Over and
Short, credit 1030 Petty Cash).

**Read-only checks after the deploy of the 29 Dec 2026 review.** They change nothing. Run each with
`docker compose exec db psql -U postgres -d easalpha_production -c "<the query>"`.

```sql
-- Salary advances whose expense was voided before the fix: the advance still stands and the next payslip would
-- recover money that was given back. Close each by hand, as the void now does (status rejected, nothing outstanding).
SELECT a.number, a.status, a.outstanding_minor FROM advances a JOIN expenses e ON e.id = a.expense_id
WHERE a.status IN ('paid','repaid') AND e.voided_at IS NOT NULL;

-- Payslips whose salary expense was voided before the fix (a paid payroll cannot be undone, so these need a decision).
SELECT p.id, p.net_minor FROM payslips p JOIN expenses e ON e.id = p.expense_id WHERE e.voided_at IS NOT NULL;

-- Employees whose own salary figure was ignored until now and is paid from the next payroll run.
-- Read the list with the owner before that run.
SELECT e.name, sc.name, sc.is_percent, esc.amount_minor, esc.percent
FROM employee_salary_components esc
JOIN salary_components sc ON sc.id = esc.salary_component_id
JOIN employees e ON e.id = esc.employee_id
WHERE sc.archived_at IS NULL
  AND ((sc.is_percent AND esc.percent IS NULL AND esc.amount_minor > 0)
    OR (NOT sc.is_percent AND esc.percent IS NOT NULL AND esc.amount_minor IS NULL));

-- Goods receipts and purchase returns that are still posted while their stock document was voided by hand.
-- A receipt is then cancelled in Purchasing; a return has no cancel (PLAN item 71).
SELECT gr.business_id, gr.number, gr.total_minor FROM goods_receipts gr
JOIN stock_documents sd ON sd.id = gr.stock_document_id
WHERE gr.status = 'posted' AND sd.status IN ('voided','cancelled');
SELECT pr.business_id, pr.number FROM purchase_returns pr
JOIN stock_documents sd ON sd.id = pr.stock_document_id
WHERE pr.status = 'posted' AND sd.status IN ('voided','cancelled');
```

What was read from the live server on 29 Dec 2026, before the deploy: no goods receipt or purchase return was posted
with a voided stock document; each of the four businesses had exactly one active owner and no audit row of a role
change; one attendance rule existed and its "Late after" was not blank; no holiday and no report schedule existed.

That deploy runs two migrations by itself (section 8.3). One gives every saved attendance rule with a blank "Late
after" the figure it really ran on and makes 15 minutes the default, so a blank field from now on means no late
rule. The other adds two columns to `order_items` and fills them with each line's product discount as it stands at
the migration.

Also to do by hand after that deploy:

- Staff invitations sent by email before the deploy were never delivered. Press Resend on each in Admin, Staff. The
  mail jobs still waiting from before the deploy carry the old argument and will fail.
- On Finance, Payment Accounts, look for a drawer that holds a balance while its cashier has no open shift. An
  expense voided after its shift was settled left the money there; the fix covers new voids only. Clear it with an
  adjustment.
- A branch that already has two sections marked as default keeps both until one of them is saved in Inventory,
  Sections. Sales take stock from the one that sorts first. Save the right one once.
- AI Pricing keeps the insights stored before the deploy until the 05:00 job runs or someone presses Refresh on the
  page.

**After the deploy of the client list of 30 Dec 2026** (deal options, refund stock rule, day number, refunds per
payment method, one profit figure, the till of a cash refund). That deploy runs no migration. Two repair tasks are
new; run each as a dry run first, read it, then apply:

```bash
docker compose run --rm backup now
docker compose exec api bin/rails finance:rebook_import_openings                 # dry run: one voucher per old import
docker compose exec -e DRY_RUN=0 api bin/rails finance:rebook_import_openings    # write
docker compose exec api bin/rails orders:repair_order_times                      # dry run: one line per order
docker compose exec -e DRY_RUN=0 api bin/rails orders:repair_order_times         # write
docker compose exec api bin/rails customers:backfill_old_names                  # dry run: one line per customer
docker compose exec -e DRY_RUN=0 api bin/rails customers:backfill_old_names     # write
docker compose exec api bin/rails finance:rebook_late_sales                     # dry run: two vouchers per payment
docker compose exec -e DRY_RUN=0 api bin/rails finance:rebook_late_sales        # write
docker compose exec api bin/rails orders:repair_offline_times                   # dry run: one line per order
docker compose exec -e DRY_RUN=0 api bin/rails orders:repair_offline_times      # write
```

What changes on the live server with that deploy:

- A deal that has options cannot be added at the till or on the QR page until one option per group is chosen. A deal
  line already on an open order is left as it is. A deal line in a guest's saved QR cart from before the deploy is
  refused with "choose one"; the guest removes it and adds it again.
- A refund no longer puts stock back by itself: it is recorded as waste unless the manager switches on "Cancelled
  before it was made". A void before cooking still returns the stock.
- New receipts carry the day number (`281226-6`). Receipts printed earlier keep theirs.
- The Financial report's gross profit rises by the period's waste (waste is now an operating cost, as in the books),
  and its net profit changes by the stock count differences and other book entries it left out before. Both now
  equal the Profit and Loss on the same page.
- A cash refund from the admin page comes out of the branch's open till. With two or more tills open the dialog
  asks which one.
- The payments export has a new last column, `kind`, and refund rows.

**After the deploy of the second part of the 29 Dec 2026 review.** That deploy runs no migration and rewrites no
stored row. Deploy it when no campaign is due. These checks change nothing; run them as the ones above.

```sql
-- Shifts still open from an earlier day. Each one holds up the lock of every later day at its branch: Day close
-- reads "Not ready (1 open shift)". Ask the owner to close it at its till, so the real count is recorded; a forced
-- lock closes it at its expected cash with no count. A shift opened yesterday evening is normal until the day end.
SELECT business_id, branch_id, business_day, opened_at FROM shifts
WHERE status = 'open' AND business_day < CURRENT_DATE ORDER BY business_day;

-- Reservations that show a deposit for which no payment was recorded. The page shows "not recorded" under the
-- figure and no longer counts it in Deposits held. The money is in no drawer, account or ledger: check each by hand.
SELECT business_id, guest_name, starts_at, status, deposit_minor FROM reservations
WHERE deposit_minor > 0 AND deposit_payment_id IS NULL;

-- Campaigns that will still go out by themselves, or that an older version left half sent. A Scheduled one may be
-- a draft the old Save draft stored with a time: confirm each with its owner. One left at Sending is not resumed
-- and can only be deleted.
SELECT business_id, name, status, scheduled_at FROM campaigns WHERE status IN ('scheduled', 'sending');
```

What was read from the live server on 29 Dec 2026, before that deploy: the Demo Cafe had one shift open since 26 Nov
2026 and no other business had a shift open from an earlier day; no reservation carried a deposit; no campaign
existed.

What changes on the live server with that deploy, and what to do by hand:

- Day close reads "Not ready (1 open shift)" for every unlocked day after an earlier day's shift was left open,
  where it read Ready before. For the Demo Cafe: close the shift of 26 Nov 2026 at its till, or lock a day with
  Force lock.
- A day that has not started can no longer be locked. A day that was locked ahead by mistake before the deploy can
  still be picked on Day close and reopened.
- Entries from the Customer Feedback QR leave the public store page and its rating. The restaurant still reads them
  under Customer Feedback and Customer Reviews.
- A delivery zone, a regular discount tier or a loyalty redemption option that was switched off earlier comes back
  on its admin page as Inactive. It was hidden, never archived. It stays unused until it is switched on, and can be
  deleted there.
- A Kitchen role login, or a custom role with `kitchen.view` and without `orders.create`, no longer has the Online
  & QR orders page and its queue.
- The reports read old days by the new rules from the first request: Order Taker Reports rise by the online and QR
  orders that nobody took, to the Sales report's figure; Discount Rate drops where many small orders are
  discounted; the Sales Calendar day popup takes money handed back off the line it went back through.
- A Trial Balance that read Balanced over a one-sided opening balance on a chart account now reads Out of balance,
  as the Balance Sheet already did. Enter the other side, usually on Owner's Capital.
- Do not run `BirthdayOffersJob` by hand on the day of the deploy. Coupons made that morning carry the old code
  (without the year), so a second run would not find them and would send those customers a second coupon. The
  job's own run at 09:00 is safe.
- AI Pricing: as after the first part, the stored insights keep their old figures until the 05:00 job runs or
  someone presses Refresh.

### 8.5 Mail, WhatsApp, Paddle, errors

- **Mail.** Set `SMTP_ADDRESS`, `SMTP_USERNAME`, `SMTP_PASSWORD` and `MAIL_FROM` in `.env`, then
  `docker compose up -d api jobs`. Check with `docker compose logs -f jobs` after a signup. A Gmail account
  forces the sender to the Gmail address. To send as `no-reply@easalpha.com`, use a transactional provider
  (Resend, Postmark, Brevo, Amazon SES) and verify the domain there.
- **WhatsApp.** Admin, Settings, WhatsApp shows the QR. The linked session is in the `easalpha_wasessions`
  volume and survives restarts and deploys. A linked phone that loses its connection is reconnected by the gateway
  and the card reads "Reconnecting"; messages wait meanwhile.
- **WhatsApp for login codes.** Login and invitation codes go out from EasAlpha's own phone, never from a
  restaurant's. Link it once in the super panel: `/super/settings`, "EasAlpha's WhatsApp for login codes", Start
  pairing, scan with a number that belongs to EasAlpha. The card shows whether codes can be sent and what happened
  to the codes of the last 24 hours. Until a phone is linked (or the Meta Cloud API is set up),
  `POST /auth/otp/request` answers 409 `otp.unavailable` in production and people sign in with email and password.
- **WhatsApp checks on the server.** `docker compose logs --since 1h whatsapp` shows each session's `connected` and
  `closed` lines with the close code. What happened to the messages:
  `docker compose exec db psql -U postgres -d easalpha_production -c "select status, count(*) from whatsapp_messages group by 1"`.
  `queued` is waiting to send, `logged` was stored only because nothing could send.
- **Paddle.** Webhooks arrive at `POST /api/v1/webhooks/paddle`. The API answers 503 until
  `PADDLE_WEBHOOK_SECRET` is set. It checks the signature and a five-minute freshness window on every event.
  Only a completed transaction for a period gives a paid period, once for each transaction id; the subscription
  events only link the Paddle subscription, and `past_due` starts the grace period.
- **Billing lifecycle.** `BillingLifecycleJob` is not in `config/recurring.yml` and never runs by itself (`PLAN.md`
  D27). It runs only from the super panel: Invoices, "Run billing lifecycle". The button answers with the
  businesses whose step failed, if any, and the page names them; fix the cause and run it again. A renewal
  invoice issued today is overdue from tomorrow, so a second run on the same day does not start the grace period.
- **Foodpanda.** The per-business secret is set in Settings, Integrations. Foodpanda posts signed JSON to
  `POST /api/v1/webhooks/foodpanda/<business slug>` with header `X-Signature: sha256=<HMAC>`.
- **Errors.** Set `SENTRY_DSN` in `.env`, then `docker compose up -d api jobs`.
- **Push notifications.** Nothing to configure on one server. Users enable push per device.

### 8.6 Demo restaurant: seed and reset

**Seed** (also completes a half-made one; a second run skips the history):

```bash
docker compose exec -e DEMO_PASSWORD=<choose one> api bin/rails demo:business
# optional: DEMO_EMAIL (default demo@easalpha.com), DEMO_NAME (default Demo Cafe), DAYS (default 30)
```

`DEMO_PASSWORD` is required. Record it in the password manager.

**Pictures**, from a laptop:

```bash
python3 scripts/demo-images.py https://api.easalpha.com/api/v1 demo@easalpha.com <the demo password>
# after a reseed, add --only-missing
```

**After seeding, by hand in the admin panel:**

- Publish the storefront: Admin, Website Config, slug `demo-cafe`, Published on. The seed leaves it
  unpublished.
- Canteen: Settings, Modules, Canteen on. Add meal sessions, enrol workers with fingerprint ids (`FP-001`,
  `FP-002`, ...), publish meal plans. Plans cover only the days you publish: copy them forward (Meal Plans,
  "Copy from the day before") or the kiosk shows no dishes.
- Devices: pairing codes made in Settings, Devices are one use each and expire after 24 hours.

**Reset:** delete the business from https://easalpha.com/super, then run the seed again.

**More history on an existing business:**

```bash
docker compose exec -e DEMO_SLUG=demo-cafe api bin/rails demo:rich
```

### 8.7 Disk

```bash
df -h /
docker system df
docker system prune -f        # build layers and unused images; the deploy already removes old EasAlpha images
```

---

## 9. Backup and restore

### 9.1 What the `backup` service does

Every night at `BACKUP_AT` (default `03:30`, in the container's `TZ`, default `Asia/Karachi`) it writes into
`BACKUP_DIR` (`~/easalpha/backups`):

| File | Holds |
|---|---|
| `easalpha-<date>.dump` | the main database, `pg_dump` custom format |
| `umami-<date>.dump` | the analytics database |
| `storage-<date>.tar.gz` | uploaded files (menu photos, logos, bill PDFs) |
| `wasessions-<date>.tar.gz` | linked WhatsApp phones. Treat it like a password |

It deletes files older than `BACKUP_KEEP_DAYS` (14). The script is `deploy/backup.sh`.

Run one now:

```bash
docker compose run --rm backup now
ls -lh backups/
docker compose logs --tail=20 backup       # "[backup] ... done" or "[backup] FAILED"
```

Always run one before a risky change.

### 9.2 Copy the backups off the server

A backup on the same disk is only half a backup. The first server took its backups down with it. The copy
must leave the building. Do it with rclone on the host (the backup container has no rclone, rsync, ssh or
curl, so `BACKUP_COPY_CMD` cannot do it):

```bash
rclone config        # add a remote named "offsite": Cloudflare R2 or Backblaze B2 (S3 type), or Google Drive
crontab -e           # add the line below: 23:30 UTC (the server's clock) is 04:30 in Pakistan, an hour after the backup
```

```
30 23 * * * rclone copy /home/ubuntu-host/easalpha/backups offsite:easalpha-backups --max-age 3d >> /home/ubuntu-host/easalpha/offsite.log 2>&1
```

Check it the next morning:

```bash
tail ~/easalpha/offsite.log
rclone ls offsite:easalpha-backups
```

Keep the bucket private.

### 9.3 Prove the backup works (once a month)

Restore the latest dump into a scratch database, then drop it:

```bash
docker compose exec -T db createdb -U postgres restore_test
docker compose exec -T db pg_restore -U postgres -d restore_test < backups/easalpha-<date>.dump
docker compose exec -T db psql -U postgres -d restore_test -c 'select count(*) from businesses'
docker compose exec -T db dropdb -U postgres restore_test
```

### 9.4 Restore the main database

This replaces what is in the database with the dump.

```bash
cd ~/easalpha
docker compose stop api jobs
docker compose exec -T db pg_restore -U postgres --clean --if-exists -d easalpha_production < backups/easalpha-<date>.dump
docker compose start api jobs
curl -s https://api.easalpha.com/api/v1/health
```

### 9.5 Restore uploads, WhatsApp sessions and analytics

```bash
docker run --rm -v easalpha_storage:/data/storage -v $PWD/backups:/b postgres:16 tar -xzf /b/storage-<date>.tar.gz -C /data
docker run --rm -v easalpha_wasessions:/data/wasessions -v $PWD/backups:/b postgres:16 tar -xzf /b/wasessions-<date>.tar.gz -C /data
docker compose stop umami
docker compose exec -T db pg_restore -U postgres --clean --if-exists -d umami < backups/umami-<date>.dump
docker compose up -d                       # volume-owner gives the restored files back to uid 1000
```

### 9.6 Restore everything onto a new server

1. Set the new server up (section 13) with the **same** `RAILS_MASTER_KEY`. Device tokens, PIN lookups and
   sync signatures only match with the old key.
2. Copy the four backup files into `~/easalpha/backups/` on the new server.
3. `docker compose stop api jobs umami`.
4. Run the restores in 9.4 and 9.5.
5. `docker compose up -d`.

Tills, kitchen screens and phones keep working after a full restore: the addresses are the same and their
device tokens match the restored devices. Orders a till sold offline sync once a cashier signs in. Anything
the server refuses shows in the till's Attention list.

If nothing was saved, the new server starts empty: every shop signs up again and every device is paired
again. Before that, write down any orders still waiting in a till's offline queue. The new server will refuse
them because the business is new.

---

## 10. Row-Level Security and the health endpoint

### 10.1 What it is

The database keeps one business's rows from another only when the API connects as the `easalpha_app` role.
`postgres` is a superuser and the policies do not bind it.

- `bin/start api` runs `db:rls` as the owner at every start. It creates the role (or sets its password from
  `EASALPHA_APP_DB_PASSWORD`), applies the policies to every table with `business_id`, and grants the role the
  tables of the main, queue, cache and cable databases.
- When `EASALPHA_APP_DB_PASSWORD` is set, `bin/start` then switches the API and the job worker to
  `easalpha_app`. The log says `Connecting as the easalpha_app role: Row-Level Security applies`.
- When it is not set, both stay on `postgres`. Every start prints a `WARNING: EASALPHA_APP_DB_PASSWORD is not set`
  block and the health endpoint answers `"rls":false`. Nothing fails, but isolation rests on the application's
  own scoping alone.
- Login, the platform admin and jobs run inside `Tenancy::Context.unscoped`, which sets the `app.rls_bypass`
  session flag the policies honour.

### 10.2 The health endpoint

```bash
curl -s https://api.easalpha.com/api/v1/health
```

Answer: `{"status":"ok","time":"...","version":"...","rls":true}`.

| Field | Meaning |
|---|---|
| `status` | `ok` when the API answers |
| `time` | the server's time |
| `version` | the API's version constant (not the commit) |
| `rls` | `true` when the API is connected as a role the policies bind. Production must show `true` |

From inside the stack (what the deploy checks):

```bash
docker compose exec -T api curl -fsS http://localhost:3001/api/v1/health
```

### 10.3 Switch Row-Level Security on, or rotate its password

```bash
cd ~/easalpha
openssl rand -hex 24                     # copy the value
nano .env                                # EASALPHA_APP_DB_PASSWORD=<the value>
docker compose up -d api jobs
curl -s https://api.easalpha.com/api/v1/health   # "rls":true
```

The role's password follows `.env` at every start, so the same steps rotate it. Emptying the line goes back
to `postgres`.

If `"rls"` stays `false`: `docker compose logs api` shows either the WARNING (the variable did not reach the
container) or a connection error for `easalpha_app` (the start that creates the role failed).

### 10.4 Check the policies

```bash
docker compose exec api bin/rails db:rls                                   # re-apply; safe to repeat
docker compose exec -T db psql -U postgres -d easalpha_production -c "select count(*) from pg_policies"
```

In development and CI the specs prove isolation: a shared tenant-isolation example runs on every resource,
and one spec connects with a raw connection as the app role. Run `bundle exec rspec`.

Code: `easalpha-api/lib/easalpha/rls.rb`, `lib/tasks/rls.rake`, `app/models/concerns/tenanted.rb`,
`app/services/tenancy/context.rb`.

---

## 11. Desktop installers and releases

### 11.1 Build on your own machine

```bash
cd easalpha-desktop
pnpm install
pnpm dist:linux     # Linux AppImage and .deb -> release/
pnpm dist:win       # Windows NSIS installer, x64 -> release/ (on Linux this needs Wine)
pnpm dist:mac       # macOS .dmg and .zip, Intel and Apple Silicon -> release/ (run on a Mac)
pnpm dist:dir       # unpacked folder only, for a quick check
```

| Target | Output in `easalpha-desktop/release/` |
|---|---|
| Linux | `EasAlpha POS-x.y.z.AppImage`, `easalpha-desktop_x.y.z_amd64.deb` |
| Windows | `EasAlpha POS Setup x.y.z.exe` |
| macOS | `EasAlpha POS-x.y.z.dmg`, `.zip` |

App id `com.easalpha.pos`, product name "EasAlpha POS". The icon is `easalpha-desktop/build/icon.png`.

### 11.2 Release a new version (the normal way)

1. Bump `"version"` in `easalpha-desktop/package.json`. Commit and push.
2. Tag and push the tag:

```bash
git tag v<x.y.z> && git push --tags
```

The `desktop` workflow then builds all three installers, attaches them to a GitHub Release, writes
`manifest.json` (`scripts/downloads-manifest.mjs`), uploads everything to `~/easalpha/downloads` on the server
over the tailnet (the manifest last), and restarts the `web` container. About 15 minutes later the Download
page (https://easalpha.com/download) offers the new version. The same tag also builds and deploys the images.

**Tag a commit whose message has no `[skip ci]`.** GitHub skips every push-triggered workflow for such a
commit, so the tag builds nothing. If that happens, or to publish again:

```bash
gh workflow run desktop.yml --ref v<x.y.z>
```

A push to `main` that only touches `easalpha-desktop/` builds the installers and keeps them as workflow
artifacts for 30 days (`easalpha-pos-ubuntu-latest`, `-windows-latest`, `-macos-latest`). It does not publish.

### 11.3 Publish by hand

```bash
scripts/publish-downloads.sh              # builds the Linux installers, then copies; --no-build skips the build
```

It takes whatever is in `easalpha-desktop/release/` (drop Windows and Mac files there from the
`easalpha-pos-downloads` workflow artifact), writes `manifest.json`, and copies everything into
`easalpha-web/public/downloads` (local site) and `deploy/downloads`. Copy `deploy/downloads` to
`~/easalpha/downloads` on the server, then:

```bash
docker compose restart web
```

Next.js lists `public/` files only when it starts. A file copied by hand answers 404 until the restart.

### 11.4 How installed apps update themselves

- The app checks its feed 20 seconds after start and every 4 hours, downloads in the background and installs
  when the app is closed. A prompt offers "Restart now" once when the download is ready. From 0.7.0 the app asks
  again when a shift is closed ("Update now?"), the quiet moment to restart. "Check for updates" is in the
  EasAlpha menu.
- The feed is baked in at build time. CI sets it to `<PUBLIC_URL>/downloads` (so
  `https://easalpha.com/downloads`). `updateUrl` in the till's `settings.json` overrides it.
- Works for the Windows installer and the Linux AppImage. The `.deb` is updated by hand. macOS needs a signed
  build. From 0.7.0 a Mac and a `.deb` install no longer try and fail: the app reads the feed's version and says
  "A new version is ready", with a button that opens the Download page, when it starts, when a shift is closed
  and from "Check for updates". A person downloads the file and installs it over the old one; printers and
  settings stay.
- The web app, kitchen screens and phones update on reload, because they load from the server.

### 11.5 Unsigned builds

The installers are not code-signed. Windows SmartScreen says "More info, Run anyway". macOS needs right-click,
Open the first time. When certificates are bought, add them as CI secrets `CSC_LINK` and `CSC_KEY_PASSWORD`.

### 11.6 Install on a till

- Linux: `sudo apt install ./easalpha-desktop_*.deb`, or make the AppImage executable (`chmod +x`) and run it
  (Ubuntu 22.04 and later also need `sudo apt install libfuse2`). 64-bit Intel or AMD only.
- Windows: run the `.exe`. From 0.7.0 it is one installer for 32-bit and 64-bit Windows 10 and for Windows 11:
  it holds both apps and installs the one the computer needs, so the file is about twice the size of 0.6.2's.
  Windows 7 and 8 are not supported. SmartScreen: "More info", then "Run anyway".
- macOS: open the `.dmg` for the Mac's chip (Apple Silicon or Intel) and drag to Applications. First open:
  right-click, Open; or System Settings, Privacy & Security, Open Anyway.

EasAlpha, About names the computer ("Windows 10 (10.0.19045), 64-bit; this app is the 32-bit one"), the settings
file and the log file. Ask a client for `logs/app.log` from the app's data folder when a till closed by itself,
would not print or would not update: it records each start, a crashed or hung screen (which the app opens again
by itself; the third crash in a minute asks instead), refused bridge calls and update errors.

On Windows and Linux the EasAlpha / View menu row is hidden to give the till the space; **Alt** shows it, and
the shortcuts below work either way. The app keeps the display awake while the till's window is open.

The app opens `https://easalpha.com/setup` by default. A self-hosted shop changes the address once in
EasAlpha, Printers (Ctrl+Shift+P).

| Menu item | Shortcut |
|---|---|
| Printers | Ctrl+Shift+P |
| Reload (keeps the page that is open) | Ctrl+R |
| Full screen | F11 |
| Kiosk mode on and off | Ctrl+Shift+K |
| Set up this device again | EasAlpha menu |

---

## 12. Shop LAN and printers

### 12.1 Set up each machine in a shop

Every till, tablet, kitchen screen, token screen, queue screen, rider phone and canteen kiosk runs the same
app and gets its role on first open:

1. Open the desktop app, or `https://easalpha.com/setup` in a browser (install it to the home screen on phones
   and tablets).
2. The owner or a manager signs in with email and password. The login is used once and is not kept.
3. Pick what the machine is, the branch, and a name such as "Counter 1".
4. The ready screen lists who can sign in on it and whether each has a PIN. Set or reset a PIN there.
5. Press Open. From now on the machine opens that screen with its PIN pad.

Admin, Settings, Devices shows every machine and can revoke one. The 6-digit pairing code still works when no
manager is at the machine.

### 12.2 Printers on the till computer

A browser alone cannot cut paper or open the cash drawer. Install the desktop app on the till PC.

Open EasAlpha, Printers (Ctrl+Shift+P) and add each printer:

| Kind | What to fill in | Use it when |
|---|---|---|
| Network | IP address and port (default 9100) | any Ethernet or Wi-Fi thermal printer. The best choice |
| System | an OS printer from the list, and "Send as" | the printer only has a driver. "Receipt commands" (the default) sends raw ESC/POS through the print queue, so cut and drawer work with any driver. "Driver page" is only for printers that do not understand ESC/POS |
| (USB, removed in 0.7.0) | | The direct USB kind never printed, because its driver was not in the installer. Install a USB printer in the operating system and add it as System. A printer saved as USB by an older version is kept, prints through the computer's default printer, and Printers says "Was a direct USB printer": press Edit and pick it under OS printer |

Each printer also has a paper width (58 mm or 80 mm), a role (receipt or kitchen) and a receipt barcode mode:

| Barcode mode | When |
|---|---|
| Code 128 (default) | Epson and most makes |
| Code 128, plain | the printed barcode scans with `{B` in front, or no barcode prints |
| Off | the printer has no barcode support |

Press "Test print" after adding a printer. It prints alignment, bold, a QR code, a barcode and a cut.

Give each network printer a fixed IP on the router.

### 12.3 The print server (tablets print through the till)

The desktop app runs a small HTTP server on the till computer, on `0.0.0.0`, port **9977** by default (change
it in Printers).

1. On the till: EasAlpha, Printers shows "Tablets print through http://LAN-IP:PORT/print" and the install's
   token.
2. In the admin panel: Settings, Print Server. Enter that IP, the port and the token. Tablets pick it up on
   their next sync. The page shows the saved token as it is, so it can be compared with the till's, changed or
   cleared.
3. Give the till computer a fixed IP on the router.
4. On Windows, allow the port through the firewall when asked on first run.

| Route | Purpose |
|---|---|
| `GET /health` | `{ "ok": true, "version": "...", "token_required": true }` |
| `GET /printers` | the printer list (needs the token) |
| `POST /print` | a print job as JSON (needs the token); HTTP 422 on a failed print |

Tablets send the token as `Authorization: Bearer <token>`. Only pages from the till's own web address
(`webUrl`) or from `printServerOrigins` in `settings.json` may call the server from a browser. The default
list is `["https://easalpha.com"]`. A shop whose tablets open another address must add it:

```json
{ "printServerOrigins": ["http://192.168.1.5:3000"] }
```

Test from any machine on the LAN:

```bash
curl http://<till ip>:9977/health
curl -X POST http://<till ip>:9977/print -H 'Content-Type: application/json' -H 'Authorization: Bearer <token>' \
  -d '{"role":"kitchen","lines":[{"text":"Table 4","bold":true,"size":2},{"divider":true},{"text":"2 x Chicken Karahi"},{"feed":3},{"cut":true}]}'
```

### 12.4 The till's `settings.json`

Location: Linux `~/.config/easalpha-desktop/settings.json`, Windows `%APPDATA%\easalpha-desktop\settings.json`.
It is read on every access, so an edit applies without a rebuild.

| Key | Purpose | Default |
|---|---|---|
| `webUrl` | the web app this till opens | `https://easalpha.com` |
| `printServerPort` | the print server's port | 9977 |
| `printServerToken` | the token tablets send | generated |
| `printServerOrigins` | other web addresses allowed to call the print server | `["https://easalpha.com"]` |
| `printers` | the printer list | empty |
| `updateUrl` | a folder holding `latest.yml` and the installers, for self-hosted updates | the feed built into the app |
| `fullScreen`, `kiosk` | open full screen, or in kiosk mode, at launch | off |

### 12.5 The till's backup folder (desktop app 0.7.0 and later)

Location: Linux `~/.config/easalpha-desktop/backup/`, Windows `%APPDATA%\easalpha-desktop\backup\`. The app's menu
opens it: EasAlpha, Backup folder.

| File | Holds |
|---|---|
| `queue-2026-12-30.jsonl` | every sale and action of that day the till queued, and a line when the server took it |
| `shift-2026-12-30-2140-1a2b3c4d.json` | a closed shift: its orders as the till had them, the count, the Z report when online |
| `shift-2026-12-30-2140-1a2b3c4d.csv` | the same orders as a table for Excel |

- Files are kept 7 days. A sale that never reached the server is carried into the newest file and is never deleted.
- If the till's own storage is lost (browser data cleared, app set up again), the till reads this folder when it
  starts, puts the unsent sales back and sends them. It says "N unsent records brought back from the backup file".
- The folder is on the same disk as the till. It does not protect against a dead disk: a till that was offline
  should be brought online before the computer is replaced or Windows is re-installed.
- "The backup file could not be written" on the till means the disk is full or read-only. Sales are still saved in
  the till's own storage.
- A till in Chrome, or on a desktop app older than 0.7.0, has no backup folder.

### 12.6 A whole shop on its own server (no internet)

Run the stack on a machine in the shop. Any machine with Docker Compose v2 works. Minimum 2 CPU, 4 GB RAM,
40 GB disk.

```bash
git clone <repo> easalpha && cd easalpha
# put master.key in easalpha-api/config/
cp deploy/.env.example deploy/.env
nano deploy/.env
cd deploy && docker compose --env-file .env up -d --build
```

In `deploy/.env` set:

| Name | Value |
|---|---|
| `COMPOSE_FILE` | `docker-compose.yml` (build here, publish ports 3000 and 3001) |
| `FORCE_SSL` | `false` |
| `PUBLIC_URL` | `http://<server-ip>:3000` |
| `API_PUBLIC_URL` | `http://<server-ip>:3001` |
| `POSTGRES_PASSWORD`, `WHATSAPP_GATEWAY_TOKEN`, `UMAMI_APP_SECRET` | random values (`openssl rand -hex 24`) |
| `RAILS_MASTER_KEY` | contents of `master.key` |
| `SUPER_ADMIN_EMAIL`, `SUPER_ADMIN_PASSWORD` | the first platform admin |

Then:

- Give the server a fixed IP on the router.
- Tills, tablets, kitchen screens and rider phones open `http://<server-ip>:3000/setup`.
- On each desktop till, set the address in EasAlpha, Printers to `http://<server-ip>:3000`. For tablets that
  print through a till, add that address to the till's `printServerOrigins`.
- Create the business at `http://<server-ip>:3000/signup`. The platform admin is `/super`.
- Check: `curl http://<server-ip>:3001/api/v1/health` and `docker compose ps`.
- Update: `git pull && cd deploy && docker compose --env-file .env up -d --build`. Migrations run on start.

Push notifications and "install to home screen" need HTTPS. When phones matter, use a real domain with a TLS
proxy: `docker-compose.caddy.yml` (Caddy on 80/443 with Let's Encrypt, `deploy/caddy/Caddyfile`) for a server
with its own public address, or the tunnel as production does.

Without Docker (only when Docker is not allowed): install Ruby, Node and PostgreSQL 16, then
`cd easalpha-api && bundle install --without development test && RAILS_ENV=production bin/rails db:prepare db:seed`
and `cd easalpha-web && pnpm install && NEXT_PUBLIC_API_URL=<api address>/api/v1 pnpm build`. Run four services
under systemd: `bin/rails server -p 3001`, `bin/jobs`, `pnpm start -p 3000`, `node server.js` (the gateway),
each with the same environment variables as `deploy/docker-compose.yml`.

---

## 13. Setting up a new server

Do the steps in order. "Laptop" means this repository on your machine, on the same tailnet. "Server" means an
SSH session on the new machine. Replace `<user>` and `<address>` with the server's SSH user and tailnet address.

### 13.1 Prepare the server (once, with sudo)

```bash
scp deploy/server-setup.sh <user>@<address>:easalpha-setup.sh       # laptop
sudo bash ~/easalpha-setup.sh && exit                                # server; log in again afterwards
```

`deploy/server-setup.sh` installs Docker Engine and Compose v2 from Docker's own repository (not the snap),
puts the user in the docker group, caps container log files, installs rclone and makes `~/easalpha`. Running
it again changes nothing.

Give a virtual machine 2 to 4 virtual CPUs. The stack runs PostgreSQL, Puma, the job worker, two Next.js
servers and the WhatsApp gateway.

The docker group can control everything Docker can. Treat the deploy user's key like a root key.

### 13.2 The server's `.env` (laptop)

```bash
SUPER_ADMIN_EMAIL=<your email> scripts/server-env.sh      # writes ~/easalpha-server.env, prints the super admin password
nano ~/easalpha-server.env                                 # SMTP_*, PADDLE_WEBHOOK_SECRET, SENTRY_DSN if used
scp ~/easalpha-server.env <user>@<address>:easalpha/.env && ssh <user>@<address> 'chmod 600 ~/easalpha/.env'
```

`scripts/server-env.sh` starts from `deploy/.env.example`, generates the database, gateway and Umami secrets,
copies the master key from `easalpha-api/config/master.key` and selects the overlay. `PROXY=tunnel` is the
default. `PROXY=caddy` selects Caddy on 80/443 for a server with its own public address. Put the file in a
password manager.

Restoring old data with an old `.env`? Use that file instead and change only the `COMPOSE_FILE` line.

### 13.3 Cloudflare Tunnel (Cloudflare dashboard)

1. DNS, Records: delete any A records for `easalpha.com`, `www` and `api`. The tunnel's own records cannot be
   added while they exist. Keep every other record (mail, verification).
2. Zero Trust, Networks, Tunnels, Create a tunnel, Cloudflared, name `easalpha`. The install page shows a
   command ending in `--token ...`. Copy that long value and skip the install.
3. Add three public hostnames, each with service type **HTTP** and URL **caddy:80**: `easalpha.com`,
   `www.easalpha.com`, `api.easalpha.com`.
4. On the server: `nano ~/easalpha/.env`, set `TUNNEL_TOKEN=<the value>`.

The SSL/TLS mode does not matter for a tunnel. "Always Use HTTPS" can stay on.

### 13.4 Tailscale (Tailscale admin console)

1. Access controls: add `"tagOwners": { "tag:ci": ["autogroup:admin"] },` and keep the rest of the policy. If
   the policy is narrow, also allow `tag:ci` to reach the server on port 22.
2. Settings, OAuth clients, Generate: scope **Auth Keys, write**, tag **tag:ci**. Copy the client id and the
   secret (shown once).
3. Machines, the server, the menu: **Disable key expiry**.
4. Keep Tailscale SSH off on the server.

### 13.5 GitHub and the first deploy (laptop)

```bash
gh auth login
DEPLOY_HOST=<address> DEPLOY_USER=<user> \
TS_OAUTH_CLIENT_ID=<client id> TS_OAUTH_SECRET=<secret> scripts/github-setup.sh
gh workflow run deploy --ref main                  # only if the push said "Everything up-to-date"
```

The script makes the deploy key (`~/.ssh/easalpha_deploy`) if missing, installs its public half on the server,
reads the server's host keys, sets every secret and variable in 5.5, and pushes.

- `DEPLOY_HOST` has no default. `DEPLOY_USER` defaults to `sajid`, so always pass it.
- Other overrides: `REPO=<owner>/easalpha`, `DEPLOY_PATH`, `DEPLOY_KEY`, `PUBLIC_URL`, `API_PUBLIC_URL`.

The first API start runs the migrations and seeds and creates the super admin from `.env`.

### 13.6 Check (server)

```bash
cd ~/easalpha
docker compose config --quiet && docker compose ps
docker compose logs cloudflared | grep -i 'registered tunnel connection'   # four lines
curl -s https://api.easalpha.com/api/v1/health
curl -sI https://easalpha.com | head -n 1
```

### 13.7 After the first start

- Restore data (9.6), or start fresh and seed the demo restaurant (8.6).
- Umami: change the admin password, add the website, set `ANALYTICS_ID` (6.7).
- Desktop installers: `gh workflow run desktop.yml --ref v<latest tag>`.
- Off-server backups: the host cron in 9.2. Do it on day one.
- WhatsApp: Admin, Settings, WhatsApp, link the phone. For login codes, link EasAlpha's own phone in the super
  panel (`/super/settings`, section 8.5).
- Mail, Paddle, Sentry: section 8.5.
- Row-Level Security: confirm `"rls":true` (section 10).
- Secrets that lived on a server you no longer control: make new ones (mail password, Paddle webhook secret).

### 13.8 Other kinds of server

`COMPOSE_FILE` in `.env` picks one overlay beside the images file:

| Server | `COMPOSE_FILE` |
|---|---|
| Nothing on the internet reaches it (production) | `docker-compose.yml:docker-compose.images.yml:docker-compose.tunnel.yml` |
| Its own public address; Caddy on 80/443 with Let's Encrypt (`caddy/Caddyfile`; DNS A records to the address, Cloudflare SSL mode Full (strict)) | `docker-compose.yml:docker-compose.images.yml:docker-compose.caddy.yml` |
| Another Caddy already holds 80/443 in Docker (append `Caddyfile.easalpha` to that Caddy's file) | `docker-compose.yml:docker-compose.images.yml:docker-compose.proxy.yml` and `PROXY_NETWORK` |
| Build on the machine, publish ports 3000 and 3001 yourself | `docker-compose.yml` |

Prebuilt images without the deploy job: set `IMAGE_REPO` and `IMAGE_TAG` in `.env`, then

```bash
cd deploy && docker compose --env-file .env -f docker-compose.yml -f docker-compose.images.yml pull
cd deploy && docker compose --env-file .env -f docker-compose.yml -f docker-compose.images.yml up -d
```

---

## 14. Known incidents and the rules they left

| When | What happened | The rule |
|---|---|---|
| 18 Oct 2026 | A deploy hung over two hours in `docker compose pull` after it had already written the new `IMAGE_TAG` into `.env`. Old images had also filled the disk to 87% | The deploy now pulls first and switches `.env` only when every image is on the server; it has timeouts and keeps only two releases. If a deploy fails, first compare the running images (`docker compose ps`) with `IMAGE_TAG` in `.env`. If they differ, set `IMAGE_TAG` back to the running tag |
| 29 Oct 2026 | Production was switched to Solid Cache. Every API request failed (`relation "solid_cache_entries" does not exist`): the cache database existed but was empty, and Rack::Attack reads the cache on every request. Reverted | Production uses Rails' file store. Never flip a cache store or database setting in production without running it locally first. To switch Solid Cache on: `docker compose exec api bin/rails db:schema:load:cache` once on the server, set `config.cache_store = :solid_cache_store` in `config/environments/production.rb`, deploy, and watch the health endpoint |
| 29 Oct 2026 | Before this date a red test suite still deployed | `images` starts only when `ci` has passed. Do not add a path that deploys around `ci` |
| 29 Oct 2026 | A release tag sat on a commit with `[skip ci]` and built nothing | Tag a commit with no `[skip ci]`. Recover with `gh workflow run desktop.yml --ref <tag>` |
| 6 Nov 2026 | Containers moved from root to uid 1000; volumes made by root gave "permission denied" on uploads and the WhatsApp session | The `volume-owner` service chowns both volumes at every `up`. Do not remove it. By hand: `docker run --rm -v easalpha_storage:/d alpine chown -R 1000:1000 /d`, and the same for `easalpha_wasessions` |
| 7 Nov 2026 | `ubuntu-latest` had no Ruby 3.3.4 build; every CI run failed at setup and nothing deployed | The `api` job stays on `ubuntu-24.04` until `.ruby-version` moves |
| Nov 2026 | The first server went down and took the database, uploads and backups with it. Its `.env` existed nowhere else | Backups must be copied off the server every night (9.2). The `.env` must also be in a password manager |
| 26 Nov 2026 | `.env` lines with a comment after the value: `SENTRY_DSN` held its own comment and the API would not start | In `.env`, comments go on their own line |
| 26 Nov 2026 | The tunnel's QUIC connections died within seconds on the office network; the site answered 530 | cloudflared runs with `--protocol http2`. Keep it |
| 26 Nov 2026 | The old proxy passed Cloudflare's address to the API, so every shop behind one Cloudflare location shared one rate limit | Caddy takes the client address from `CF-Connecting-IP`. Keep `trusted_proxies` and `client_ip_headers` in the Caddyfile |
| 29 Dec 2026 | Found in a review: production had never sent a WhatsApp message (77 stored, 0 sent). The delivery job ran with no business set, Row-Level Security hid its own message from it, and it did nothing. The specs left `whatsapp_messages` out of the policies, so they passed | A job that reads a business's rows enters that business first. The specs apply the policies to the same tables as `db:rls`; a spec for a job runs it inside `as_app_role` |
| 29 Dec 2026 | Same review: the Demo Cafe's unscanned pairing asked WhatsApp for new codes without end (1,137 closes in four days), and the card read "Not connected" while it did | An unscanned session stops when its codes run out and is not resumed at boot. One connection per session |
| 29 Dec 2026 | Same review: from 2 Dec 2026 login codes went through the phone of any business the number belonged to or was invited by. A business could add someone's number as staff, read that person's code in its own WhatsApp and sign in as them | A code goes out only through a sender EasAlpha controls: the Meta Cloud API or EasAlpha's own linked phone. Never a business's phone |
| 29 Dec 2026 | Found in the same review, from the server's own log: live updates had never worked on production. `db/cable_schema.rb` was empty and there was no `db/cable_migrate`, so the cable database had no `solid_cable_messages` table. Every broadcast failed and was swallowed (a failed broadcast never fails a request), every `/cable` connection logged `relation "solid_cable_messages" does not exist`, and the till, kitchen display and token screen fell back to asking every 5 to 10 seconds. The tests use the test adapter and could not see it | The table comes from a migration in `db/cable_migrate` (an existing server) and from `db/cable_schema.rb` (a new one); `spec/deploy/cable_schema_spec.rb` checks both files. After a deploy, `docker compose logs api` must show no `solid_cable_messages` error |
| 29 Dec 2026 | Same review: `ReportScheduleJob` looked its schedule up with no business set, where Row-Level Security hides it (Active Record's `unscoped` does not lift the policy), so no scheduled report could have been sent. No business had made a schedule yet | The same rule as the WhatsApp job: read the business's id inside `Tenancy::Context.unscoped`, then run inside the business; the spec runs the job in `as_app_role` |
| 29 Dec 2026 | Whole-app review: staff invitation emails had never been delivered. The mail job was given the invitation record, started with no business set, and Row-Level Security hid the record from it | A mail job is given plain values (address, names, the link), never a record of a business. Invitations sent by email before the fix: press Resend |
| 29 Dec 2026 | Same review: a person who belongs to two businesses saw only the one they were signed in to, and switching business answered 404. Row-Level Security hid the memberships of the other business | A read that crosses businesses for one person (`Membership.all_for_user`) goes through `EasAlpha::Rls.as_platform`, with the user id taken from the token, and reads the role and permissions there too |
| 29 Dec 2026 | Same review: the billing lifecycle had never run. `BillingLifecycleJob` is in no schedule, so no trial reminder, renewal invoice, grace or read-only step had ever happened. The four businesses were all still in trial, so nobody was affected. Run for the first time as it was, it would have made an ended trial read-only on the spot, with no message before it | The job stays out of `config/recurring.yml` until the owner decides (`PLAN.md` D27). It now gives 7 days of notice before read-only, saves each business's step whole or not at all, and one failing business does not stop the rest. Before it is switched on: confirm reported invoices and set a far trial end on accounts that must not be billed |
| 29 Dec 2026 | Same review: a Manager (anyone with `staff.manage`) could give himself the Owner role, copy the Owner role, or set the owner's PIN and sign in as the owner on a till. Read on the live server the same day: each business had exactly one active owner and no audit row of a role change, so it was not used | Nobody gives access he does not hold, and nobody changes a member who holds more than he does: role, permissions, branches, PIN, sessions, active or not. Only an owner changes an owner |
| 29 Dec 2026 | Same review: any cashier could add loyalty points to a customer with `POST /loyalty/adjust` and redeem them as a discount | A manual change of points needs approval of `discounts.above_limit`: the member's own permission or a manager's PIN |
| 29 Dec 2026 | Same review: PIN guessing was never locked out. A right PIN typed between guesses cleared the count of wrong ones, so every PIN of a business could be tried on a till. And the answer "this PIN is already in use" told a member who sets PINs which PINs exist | Wrong PINs have a second count that a right PIN does not clear: 20 in an hour lock the till, or the member's approvals, for 15 minutes. Each PIN a member who is not an owner tries to set is counted too. The counts live in the Rails cache, which is the file store of the one server |
| 29 Dec 2026 | Same review: every signed-in member read the business-wide alerts, so a kitchen or rider session saw the day's sales in the daily summary and each shift's cash short | The alerts that carry money (`Notification::MONEY_KINDS`) are shown only to members who are also sent them as a push. The list, the bell count, mark as read and delete all use `Notification.visible_to` |
| 29 Dec 2026 | Same review: the branch limit of a member held only for the branch a request worked at. A member limited to one branch opened, changed and paid another branch's orders, purchase orders, stock documents, drawers and expenses by their ids. Such a member also signed in at the main branch and then got 403 on every request | A record that belongs to a branch is loaded through a branch guard (`OrderBranchGuard`, `PurchasingBranchGuard`, `StockBranchGuard`, `CashBranchGuard`). A member limited to some branches signs in at one of their own |
| 29 Dec 2026 | Whole-app review, second part: entries from the Customer Feedback QR are private and carry the guest's name, phone and table in the comment. The public store page listed them as reviews and counted them in its rating | The public store page reads only reviews whose source is not `qr`, for the list and for the rating (`StorefrontController#show`). Private text never goes on a page that needs no login |
| 29 Dec 2026 | Same part: both guest order endpoints (the storefront and the QR table page) took any active product by its id. A dish hidden from online, or one of a staff menu, could be ordered with a hand-made request, and a dish with sizes sent with no size was charged its base price, which is nothing on a dish priced by its sizes | A guest's lines pass `Orders::GuestMenu.check!` before the order is built: only the dishes and deals the guest menus show, a size of the dish's own (and always a size for a dish priced only by its sizes), and the menu's hours where no cashier stands in between. The till keeps its own rules |
| 29 Dec 2026 | Same part: the store page listed dishes and added up the cart at the base price, while the order was charged the price of its order type at the branch, so a guest could be charged another amount than the page showed | The store page shows, for each dish and size, what a delivery and a pickup order pay, from `Product#price_for`, the call the order is charged by |
| 29 Dec 2026 | Same part: a login that held only `kitchen.view` (the Kitchen role, or `KDS` alone) read online and QR guests' phone numbers and addresses in the queue of online and QR orders, could accept or reject their orders, and heard the till's live feed | The queue (`QrOrdersController`) and `OrdersChannel` ask for `orders.create`. The kitchen display's cards carry no customer name or phone |
| 29 Dec 2026 | Same part: with cashier accept on, a guest's round that still waited for the cashier was already on the kitchen display as a line of the running order, so it could be cooked before it was accepted, or although it was rejected. The first fix hid every line not yet sent, which would also have hidden the lines moved by a table merge | The display leaves out only the round that waits for the cashier (`Qr::Ordering.waiting_round`, while `qr_status` is `pending`). A table merge sends the moved unsent lines to the kitchen with a `changed` ticket |
| 29 Dec 2026 | Same part: a campaign sent while WhatsApp could not send was marked Sent with a count, although every message was only stored, and a sent campaign cannot be sent again. A send that stopped part-way began again from the first customer. No campaign existed on the live server, so nobody was affected | `Campaigns::Sender.send!` asks `Whatsapp::Provider.require_live!` before it changes anything. Send now answers 409 `whatsapp.not_connected`; a scheduled campaign that is due stays Scheduled and the owner is told once. The send is one transaction that holds the campaign's row, and its delivery jobs go to the queue inside it |
| 29 Dec 2026 | Same part: `PreorderDueJob` looked at open orders only, so a pre-order paid in full, whose status is paid, was never announced to anyone. The first fix had no limit on the past and would have announced every old paid pre-order on its first run | The job takes open orders and orders the kitchen still has lines to make, due from two hours ahead back to twelve hours ago |
| 29 Dec 2026 | Same part: a shift left open from an earlier day did not hold up the lock of a later day and was not closed by a forced lock, so its close later wrote its count on a locked day. The Day close page also offered the calendar date, so after midnight a day that had not started could be locked, and every sale was refused the next morning. The Demo Cafe had a shift open since 26 Nov 2026 | A day answers for its own shifts and for any earlier shift that is still open (`Shifts::DayCloser.shifts_for`). A day later than the branch's business day cannot be locked (`day.not_started`, 400). After the deploy, run the open-shift check in section 8.4 |
| 29 Dec 2026 | A phone scanned on the live server said logged in while the card read "WhatsApp closed the pairing (515)", four times. After a scan WhatsApp closes the link once and wants it opened again; the gateway read "scanned" from the socket's `user`, which Baileys 7.0.0-rc14 copied when it made the socket, so the new link was deleted. The test's stand-in had set `user` by hand | The gateway goes by its own record of the scan. A stand-in for a library behaves as the library does: check it against the real one once (here, offline against a closed port) |
| 30 Dec 2026 | An iPhone scanning the code said "Check your connection and try again" and the gateway logged "failed to ack notification", then the code ran out (408). Newer WhatsApp apps send the gateway a `companion_reg_refresh` notice before pairing; Baileys 7.0.0-rc14 could not answer a notice before a phone was linked | Baileys 7.3.1, which answers it. It runs on the image's Node 20. A phone-side error with that log line means the library is behind WhatsApp: upgrade it first |
| 26 Nov 2026 | Tailscale SSH does not admit `tag:ci` | Tailscale SSH stays off on the server. Key expiry stays disabled |
| 6 Dec 2026 | `easalpha-web/next.config.ts` imported from `src/`. The web image's runtime stage copies only `next.config.ts`, `.next`, `public` and `node_modules`, so `next start` crashed and the site answered 502. The deploy still reported success because it only checks the API | `next.config.ts` must never import from `src/`. A new guide page's slug goes in **both** `GUIDES` (`src/components/site/guides.ts`) and `GUIDE_SLUGS` in `next.config.ts`; the test `src/test/next-config-guides.test.ts` guards this. After every deploy, curl the home page too |
| Dec 2026 | No page hydrated on `next dev` | The Content-Security-Policy in `next.config.ts` adds `'unsafe-eval'` only when `NODE_ENV` is `development`. Do not remove it, and do not add it for production |
| 5 Dec 2026 | Receipts came out uncut or half-printed: a System printer printed a driver page, which has no cut | System printers send raw ESC/POS by default since desktop 0.6.0. For a cut, use the desktop app with a Network printer or System in "Receipt commands" mode. A browser alone never cuts |

---

## 15. Troubleshooting

| Symptom | Cause | Fix |
|---|---|---|
| Site answers 502 | cloudflared is up but Caddy cannot reach `web` or `api`, or the web container crashed | `docker compose ps`, then `docker compose logs caddy web api`. If `web` restarts in a loop with `MODULE_NOT_FOUND`, see the 6 Dec 2026 rule; roll back (5.4) |
| Site answers 530 or error 1033 | the tunnel is down | `docker compose logs cloudflared`. Check `TUNNEL_TOKEN` and that the command still has `--protocol http2`. `docker compose up -d cloudflared` |
| Every `docker compose` command fails with "TUNNEL_TOKEN is not set in .env" | the line is empty | fill it in. To work before the token exists: `export TUNNEL_TOKEN=pending` in that shell |
| Every API request fails right after a deploy | a migration or setting the new code needs is missing; or the cache incident | `docker compose logs --tail=100 api`. Roll back (5.4) |
| API container will not start | a bad `.env` value, often a comment after a value; or a wrong `RAILS_MASTER_KEY` | read `docker compose logs api`; fix `.env`; `docker compose up -d api jobs` |
| Screens update only every few seconds, or the API log says `relation "solid_cable_messages" does not exist` | the cable database has no table (the 29 Dec 2026 incident) | `docker compose exec api bin/rails db:migrate:cable`, then `docker compose restart api`. A deploy does this by itself: `bin/start` runs `db:prepare` and then grants the table to the app role |
| Health shows `"rls":false` | `EASALPHA_APP_DB_PASSWORD` is empty or did not reach the container | section 10.3 |
| Deploy fails at "Join the tailnet" | the Tailscale OAuth secret is wrong or expired, or `tag:ci` has no owner | make a new OAuth client (13.4); `gh secret set TS_OAUTH_CLIENT_ID` and `gh secret set TS_OAUTH_SECRET` |
| Deploy fails at the SSH step, "No SSH answer" or host key refused | the server is off the tailnet (key expiry), Tailscale SSH is on, or the host keys changed | on the server `tailscale status`; keep Tailscale SSH off; refresh `DEPLOY_KNOWN_HOSTS` (5.5) |
| Deploy fails with "Could not pull the new images" | the server could not reach ghcr.io | the running version was left as it was. Run the deploy again: `gh workflow run deploy --ref main` |
| Deploy fails with "API did not become healthy in 5 minutes" | the new API crashes at start; the log is printed in the run | fix forward, or roll back (5.4) |
| Deploy says ".env missing on the server" | no `~/easalpha/.env` | section 13.2 |
| A push did not deploy | `ci` failed; or the commit message has `[skip ci]` | `gh run list --limit 5`; fix the tests, or `gh workflow run images --ref main` |
| A new installer on the Download page answers 404 | Next.js lists `public/` files only at start | `docker compose restart web` |
| Uploads or the WhatsApp session fail with "permission denied" | a volume is owned by root | `docker compose logs volume-owner`; the chown commands in section 14 |
| Signup sends no welcome email | `SMTP_ADDRESS` is empty | section 8.5 |
| Paddle webhooks answer 503 | `PADDLE_WEBHOOK_SECRET` is empty | set it; `docker compose up -d api jobs` |
| WhatsApp messages are "logged" ("Not sent" in Send Logs) | no phone is linked, or the API has no `WHATSAPP_GATEWAY_URL` (local) | Admin, Settings, WhatsApp, scan the QR; locally start the gateway and pass the URL and token |
| WhatsApp messages wait, then fail with "Not sent after 6 tries" | the linked phone could not reconnect for about sixteen minutes, or the gateway was down that long | the connection card says why; `docker compose logs --since 1h whatsapp`; Disconnect and link again if it does not come back |
| The WhatsApp card reads "Linked, not connected" | WhatsApp refused the number (403, 411), or another gateway took the link over (440). The card shows which | Connect again; for 403 or 411, Disconnect and link the phone again or another number |
| The phone says "Check your connection and try again" on scanning, and the code then runs out | the phone's own internet, or the gateway's library is older than the WhatsApp app expects (its log reads "failed to ack notification") | `docker logs easalpha-whatsapp-1`; with that line, upgrade `@whiskeysockets/baileys` in `easalpha-whatsapp` |
| "Codes by WhatsApp are not available right now" at login | EasAlpha's own phone is not linked and the Meta Cloud API is not set up | super panel, `/super/settings`, link the phone (section 8.5) |
| Every gateway call answers 401 | `WHATSAPP_GATEWAY_TOKEN` is empty or differs between `api`/`jobs` and `whatsapp` | set one value in `.env`; `docker compose up -d api jobs whatsapp` |
| Disk is filling | old images, or backups | `docker system df`, `docker system prune -f`, check `BACKUP_KEEP_DAYS` |
| Local: Rails refuses to start, "A server is already running" | a stale `tmp/pids/server.pid` | `bin/dev` removes it; or `rm easalpha-api/tmp/pids/server.pid` |
| Local: API cannot connect to the database | the container is stopped | `docker start easalpha-pg` |
| Local: the dev server serves pages with no CSS or JS | a production build ran beside `pnpm dev` | stop it, `rm -rf easalpha-web/.next`, start again |
| Local: `tsconfig.json` shows changed `include` lines after a build | a build with `NEXT_DIST_DIR` set rewrites them | revert `easalpha-web/tsconfig.json` before committing |
| Local: `pnpm start` in the desktop app prints `bad option: --...` | `ELECTRON_RUN_AS_NODE=1` is set | `env -u ELECTRON_RUN_AS_NODE pnpm start` |
| Till: "No printer has been added on this computer yet" | no printer is configured in the desktop app | EasAlpha, Printers, add the receipt printer |
| Till: receipt is not cut, rows run together | printed through the browser, or a System printer in "Driver page" mode with a text-only driver | install the desktop app; add the printer as Network (TCP 9100), or System with "Receipt commands" |
| Till: the barcode scans with `{B` in front, or does not print | a clone printer | set the printer's barcode mode to "Code 128, plain" or "Off" |
| Tablet cannot print through the till: 403 | the tablet's web address is not in `printServerOrigins`, or the token is wrong | add the address in the till's `settings.json`; re-enter the token in Admin, Settings, Print Server |
| Tablet cannot print through the till: no answer | the till's IP changed, or the firewall blocks port 9977 | give the till a fixed IP; allow the port; `curl http://<till ip>:9977/health` |
| Desktop app shows "Cannot reach the server" | wrong `webUrl`, or no network on first load | EasAlpha, Printers, fix the address; Retry |

---

## 16. Files

| File | Purpose |
|---|---|
| `deploy/docker-compose.yml` | the services; builds from source when used alone |
| `deploy/docker-compose.images.yml` | overlay: use the ghcr.io images instead of building |
| `deploy/docker-compose.tunnel.yml` | overlay (production): cloudflared and Caddy in the stack, no port published |
| `deploy/caddy-tunnel/Caddyfile` | that Caddy's whole configuration, reloaded by every deploy |
| `deploy/docker-compose.caddy.yml`, `deploy/caddy/Caddyfile` | overlay for a server with its own public address |
| `deploy/docker-compose.proxy.yml`, `deploy/Caddyfile.easalpha` | overlay for a server where another Caddy runs in Docker |
| `deploy/backup.sh` | the nightly backup loop; `backup.sh now` for one backup |
| `deploy/server-setup.sh` | one-time root setup of a new server |
| `deploy/.env.example` | template of the server's `.env` |
| `deploy/downloads/` | desktop installers served at `/downloads` (binaries are not committed) |
| `.github/workflows/ci.yml` | tests on every push and pull request |
| `.github/workflows/images.yml` | builds the images after `ci` passes, then calls `deploy.yml` |
| `.github/workflows/deploy.yml` | the deploy; also by hand to redeploy or roll back |
| `.github/workflows/desktop.yml` | desktop installers and the Download page |
| `easalpha-api/bin/start` | container start: `bin/start api` or `bin/start jobs` |
| `easalpha-api/bin/dev` | local API plus job worker |
| `easalpha-api/bin/jobs` | the Solid Queue worker and scheduler |
| `easalpha-api/config/recurring.yml` | the recurring jobs |
| `easalpha-api/lib/tasks/` | `demo.rake`, `finance.rake`, `orders_repair.rake`, `rls.rake`, `audit.rake` |
| `scripts/dev-up.sh`, `scripts/dev-down.sh` | start and stop everything locally |
| `scripts/github-setup.sh` | GitHub secrets, variables, deploy key, push |
| `scripts/server-env.sh` | writes a new server's `.env` |
| `scripts/publish-downloads.sh`, `scripts/downloads-manifest.mjs` | put installers on the Download page by hand |
| `scripts/demo-images.py` | brand pictures for a demo business |
| `scripts/smoke/phase1.sh`, `scripts/smoke/phase2.sh`, `scripts/e2e-web.mjs` | checks against a running system |
| `CREDENTIALS.md` | local development logins and URLs only |
