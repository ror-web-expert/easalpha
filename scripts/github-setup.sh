#!/usr/bin/env bash
# One-time GitHub setup for EasAlpha: creates the private repository, sets the deploy secrets and variables the workflows
# use, installs the deploy key on the server and pushes the code (which triggers the first build and deploy).
#
#   gh auth login                                  # once, in a browser
#   DEPLOY_HOST=<server ip> scripts/github-setup.sh  # other defaults below; override with env vars, e.g. REPO=myorg/easalpha
#
# Moving to a new server is the same command with the new address: it points the secrets at it, installs the deploy key
# there and checks it (docs/OPERATIONS.md, "Moving to a new server"). Running it again changes nothing else.
#
# Secrets set:   DEPLOY_HOST, DEPLOY_USER, DEPLOY_SSH_KEY, DEPLOY_KNOWN_HOSTS, DEPLOY_PATH, DEPLOY_DOWNLOADS_PATH, and
#                TS_OAUTH_CLIENT_ID and TS_OAUTH_SECRET when given (a server only the tailnet reaches: the deploy joins it
#                as tag:ci)
# Variables set: API_PUBLIC_URL (baked into the web image), PUBLIC_URL (desktop installers' update feed)
set -euo pipefail
cd "$(dirname "$0")/.."

REPO="${REPO:-easalpha}"                              # "name" (under your user) or "owner/name"
VISIBILITY="${VISIBILITY:-private}"
# No default: the first server (103.173.62.218, shared) went down in Nov 2026, and a stale default would point every
# deploy at it again.
DEPLOY_HOST="${DEPLOY_HOST:?set DEPLOY_HOST to the server address, e.g. DEPLOY_HOST=203.0.113.10 scripts/github-setup.sh}"
DEPLOY_USER="${DEPLOY_USER:-sajid}"
DEPLOY_PATH="${DEPLOY_PATH:-/home/$DEPLOY_USER/easalpha}"
DEPLOY_KEY="${DEPLOY_KEY:-$HOME/.ssh/easalpha_deploy}"   # private key; public half goes to the server
PUBLIC_URL="${PUBLIC_URL:-https://easalpha.com}"
API_PUBLIC_URL="${API_PUBLIC_URL:-https://api.easalpha.com}"
BRANCH="$(git rev-parse --abbrev-ref HEAD)"

command -v gh >/dev/null || { echo "gh (GitHub CLI) is not installed: https://cli.github.com"; exit 1; }
gh auth status >/dev/null 2>&1 || { echo "Not logged in: run 'gh auth login' first"; exit 1; }

[ -f "$DEPLOY_KEY" ] || ssh-keygen -t ed25519 -N "" -C "easalpha-deploy@github-actions" -f "$DEPLOY_KEY" -q
echo "1/5 Deploy key on the server ($DEPLOY_USER@$DEPLOY_HOST)"
ssh-copy-id -i "$DEPLOY_KEY.pub" "$DEPLOY_USER@$DEPLOY_HOST" >/dev/null 2>&1 || true
ssh -i "$DEPLOY_KEY" -o IdentitiesOnly=yes -o BatchMode=yes "$DEPLOY_USER@$DEPLOY_HOST" "mkdir -p '$DEPLOY_PATH/downloads' && echo '   key works'"
# The server's own host keys, read from its /etc/ssh over this signed-in session (not ssh-keyscan, which trusts
# whatever answers): the deploy refuses any other machine that answers on DEPLOY_HOST.
KNOWN_HOSTS="$(ssh -i "$DEPLOY_KEY" -o IdentitiesOnly=yes -o BatchMode=yes "$DEPLOY_USER@$DEPLOY_HOST" 'cat /etc/ssh/ssh_host_*_key.pub' \
  | awk -v h="$DEPLOY_HOST" 'NF >= 2 { print h, $1, $2 }')"
[ -n "$KNOWN_HOSTS" ] || { echo "Could not read the server's host keys from /etc/ssh"; exit 1; }

echo "2/5 Repository $REPO ($VISIBILITY)"
if git remote get-url origin >/dev/null 2>&1; then
  echo "   origin already set: $(git remote get-url origin)"
  FULL="$(gh repo view --json nameWithOwner -q .nameWithOwner)"
else
  gh repo create "$REPO" "--$VISIBILITY" --source . --remote origin >/dev/null
  FULL="$(gh repo view --json nameWithOwner -q .nameWithOwner)"
  echo "   created https://github.com/$FULL"
fi

echo "3/5 Secrets"
gh secret set DEPLOY_HOST --repo "$FULL" --body "$DEPLOY_HOST"
gh secret set DEPLOY_USER --repo "$FULL" --body "$DEPLOY_USER"
gh secret set DEPLOY_PATH --repo "$FULL" --body "$DEPLOY_PATH"
gh secret set DEPLOY_DOWNLOADS_PATH --repo "$FULL" --body "$DEPLOY_PATH/downloads"
gh secret set DEPLOY_SSH_KEY --repo "$FULL" < "$DEPLOY_KEY"
gh secret set DEPLOY_KNOWN_HOSTS --repo "$FULL" --body "$KNOWN_HOSTS"

if [ -n "${TS_OAUTH_CLIENT_ID:-}" ] || [ -n "${TS_OAUTH_SECRET:-}" ]; then
  : "${TS_OAUTH_CLIENT_ID:?give TS_OAUTH_CLIENT_ID and TS_OAUTH_SECRET together}" "${TS_OAUTH_SECRET:?give TS_OAUTH_CLIENT_ID and TS_OAUTH_SECRET together}"
  gh secret set TS_OAUTH_CLIENT_ID --repo "$FULL" --body "$TS_OAUTH_CLIENT_ID"
  printf '%s' "$TS_OAUTH_SECRET" | gh secret set TS_OAUTH_SECRET --repo "$FULL"
  echo "   Tailscale OAuth client set: deploys join the tailnet as tag:ci"
fi

echo "4/5 Variables"
gh variable set API_PUBLIC_URL --repo "$FULL" --body "$API_PUBLIC_URL"
gh variable set PUBLIC_URL --repo "$FULL" --body "$PUBLIC_URL"

echo "5/5 Push $BRANCH (starts the ci, images and desktop workflows)"
git push -u origin "$BRANCH"
echo
echo "Done. Watch the first deploy:  gh run watch   (or https://github.com/$FULL/actions)"
echo "Nothing new was pushed (\"Everything up-to-date\")? Deploy the current $BRANCH to the server with: gh workflow run deploy --ref $BRANCH"
echo "Server .env must exist at $DEPLOY_PATH/.env (deploy/.env.example is the template)."
