#!/usr/bin/env bash
# End-to-end check of WhatsApp sending, without a phone, run the way the live server runs it: the API as the
# restricted database role (row security on), the real job worker, and the real gateway code with a stand-in for
# WhatsApp. Nothing leaves this machine. It follows a message from Manual Send through the queue to the gateway and
# the delivered and read reports back, a dropped connection, STOP, and login codes through EasAlpha's own phone only.
#
# Why it exists: until 29 Dec 2026 the live server never sent a message while every test passed. The job worker has
# no business of its own, row security hid the messages from it, and the tests ran as the database owner.
#
# Needs PostgreSQL up with the development database prepared and seeded (scripts/dev-up.sh once does both), and the
# gateway's packages (cd easalpha-whatsapp && npm install). It runs pending migrations and applies the row security
# policies itself, as the database owner, so it tests the code as it stands. It uses its own ports (3011, 3978, 3979) and
# takes about two minutes. It leaves one "E2E WhatsApp Test" customer, its messages and a few audit rows in the development
# database each time; the customer is safe to delete.
set -uo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
OUT="$ROOT/tmp/logs/whatsapp-e2e"; mkdir -p "$OUT"; rm -rf "$OUT/sessions" "$OUT/sent.jsonl"

# Another job worker on this database would take these messages first and send them through whatever gateway it
# knows, which may have a real phone linked. Refuse to run beside one. A worker of another project on this machine
# is no danger, so when one is running the database is asked whether it is registered here (workers report every
# minute); no answer counts as yes.
if pgrep -f 'solid-queue' >/dev/null 2>&1; then
  alive=$(cd "$ROOT/easalpha-api" && bin/rails runner 'puts SolidQueue::Process.where("last_heartbeat_at > ?", 90.seconds.ago).count' 2>/dev/null | tail -1)
  if [ "${alive:-1}" != "0" ]; then
    echo "A job worker is running on the development database: the local system, or one it left behind."
    echo "Stop the local system first (scripts/dev-down.sh). 'pgrep -fl solid-queue' lists a worker that is still running."
    exit 2
  fi
fi
for port in 3011 3978 3979; do
  if ss -ltn 2>/dev/null | grep -q ":$port "; then echo "Port $port is in use; this check needs 3011, 3978 and 3979."; exit 2; fi
done

# As the database owner, before the switch: pending migrations (the API refuses to start with one), then the
# restricted role, its grants and the policies as the code has them now (a new development database has none of the
# three: scripts/dev-up.sh only prepares and seeds).
if ! (cd "$ROOT/easalpha-api" && bin/rails db:prepare > "$OUT/rls.log" 2>&1 && bin/rails db:rls >> "$OUT/rls.log" 2>&1); then echo "Could not prepare the database and apply row security. See $OUT/rls.log"; exit 2; fi

export PGUSER=easalpha_app PGPASSWORD="${EASALPHA_APP_DB_PASSWORD:-easalpha_app}"
export WHATSAPP_GATEWAY_URL=http://localhost:3978 WHATSAPP_GATEWAY_TOKEN=whatsapp-e2e-token
# Nothing leaves this machine: with Meta Cloud API credentials in the shell, codes would go to the real Meta.
unset WHATSAPP_ACCESS_TOKEN WHATSAPP_PHONE_NUMBER_ID
PIDS=()
# Only what this script started, and it waits until they are gone, so nothing is left running.
stop() { for pid in "${PIDS[@]}"; do kill "$pid" 2>/dev/null; done; wait "${PIDS[@]}" 2>/dev/null; }
trap stop EXIT

cat > "$OUT/queue.yml" <<'YML'
development:
  dispatchers:
    - polling_interval: 1
      batch_size: 100
  workers:
    - queues: [ messages ]
      threads: 1
      processes: 1
      polling_interval: 0.2
YML

PORT=3978 CONTROL_PORT=3979 EASALPHA_API_URL=http://localhost:3011 node "$ROOT/scripts/whatsapp-e2e/gateway.mjs" "$OUT/sessions" "$OUT/sent.jsonl" > "$OUT/gateway.log" 2>&1 &
PIDS+=($!)
(cd "$ROOT/easalpha-api" && exec bin/rails server -p 3011 -P "$OUT/api.pid" > "$OUT/api.log" 2>&1) &
PIDS+=($!)
(cd "$ROOT/easalpha-api" && exec bin/jobs start -c "$OUT/queue.yml" --skip-recurring > "$OUT/jobs.log" 2>&1) &
PIDS+=($!)

echo "Starting the stand-in gateway, the API as easalpha_app and the job worker..."
for _ in $(seq 1 90); do
  if curl -fs http://localhost:3011/api/v1/health >/dev/null 2>&1 && ss -ltn 2>/dev/null | grep -q ':3978 ' && pgrep -f 'solid-queue-worker' >/dev/null 2>&1; then break; fi
  sleep 1
done
if ! curl -fs http://localhost:3011/api/v1/health >/dev/null 2>&1; then echo "The API did not start. See $OUT/api.log"; exit 2; fi
if ! pgrep -f 'solid-queue-worker' >/dev/null 2>&1; then echo "The job worker did not start. See $OUT/jobs.log"; exit 2; fi

SENT="$OUT/sent.jsonl" node "$ROOT/scripts/whatsapp-e2e/drive.mjs"
code=$?
echo "Logs and what the gateway sent: $OUT"
exit $code
