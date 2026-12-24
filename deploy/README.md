# Deploying EasAlpha

One server, five containers: PostgreSQL, the API, the job worker, the web app and the WhatsApp gateway.

```bash
cp deploy/.env.example deploy/.env      # fill in the values; RAILS_MASTER_KEY is easalpha-api/config/master.key
cd deploy && docker compose --env-file .env up -d --build
```

Prebuilt images from GitHub Actions instead of building here: set `IMAGE_REPO` and `IMAGE_TAG` in `.env` and list `docker-compose.images.yml` in `COMPOSE_FILE` (see `.env.example`). A server nothing on the internet reaches (production since 26 Nov 2026, a VM behind NAT): add `docker-compose.tunnel.yml`, which runs a Cloudflare Tunnel and Caddy (`caddy-tunnel/Caddyfile`) in the stack and publishes no port; `server-setup.sh` prepares such a server once. A server with its own public address: `docker-compose.caddy.yml`, Caddy on ports 80/443 with `caddy/Caddyfile`. A server where another TLS proxy already runs in Docker: `docker-compose.proxy.yml` instead, which joins that proxy's network; `Caddyfile.easalpha` is the matching Caddy snippet. A new server's `.env`: `scripts/server-env.sh`. Step-by-step for Ubuntu, Mac, a LAN and the desktop installers: `docs/OPERATIONS.md`; the production server, pipeline and daily operations: `docs/OPERATIONS.md`.

Then put a TLS proxy in front (Caddy example):

```
pos.example.pk { reverse_proxy localhost:3000 }
api.example.pk { reverse_proxy localhost:3001 }
```

On a shop LAN without a domain, set `FORCE_SSL=false`, `PUBLIC_URL=http://<server-ip>:3000` and `API_PUBLIC_URL=http://<server-ip>:3001`; tills, tablets, the kitchen display and rider phones open those addresses. Browsers allow push notifications and installable apps only on HTTPS or localhost, so use the TLS proxy when phones are involved.

First start runs the migrations and creates the super admin from `SUPER_ADMIN_EMAIL` and `SUPER_ADMIN_PASSWORD` (sign in at `/super`). The demo business is seeded in development only; on a server create your business from `/signup`. Every container restarts on its own after a reboot (`restart: unless-stopped`).

Backups: the `pgdata` volume (database), `storage` (uploaded images and documents) and `wasessions` (the linked WhatsApp phone). Updates: run the compose command again; migrations run on start. The API, job worker and WhatsApp containers run as uid 1000, not root; the one-shot `volume-owner` service gives `storage` and `wasessions` to that uid before they start, so volumes left by an older root image need nothing by hand.

The desktop POS installers are built from `easalpha-desktop/` (`pnpm dist:linux`, `pnpm dist:win`, `pnpm dist:mac`) or by the `desktop` GitHub Actions workflow. The app opens `PUBLIC_URL/pos`; set that address once in EasAlpha > Printers on each till.
