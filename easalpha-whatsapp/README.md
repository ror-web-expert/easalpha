# easalpha-whatsapp

WhatsApp gateway for EasAlpha. The owner opens Settings, WhatsApp, Connect a phone, scans the QR code with any WhatsApp number (WhatsApp, Linked devices, Link a device), and EasAlpha sends receipts, account statements, vouchers and owner alerts from that number. No Meta business account is needed.

Run it next to the API:

```bash
cd easalpha-whatsapp && npm install && WHATSAPP_GATEWAY_TOKEN=change-me EASALPHA_API_URL=http://localhost:3001 npm start   # listens on 3010
```

Point the API at it: `WHATSAPP_GATEWAY_URL=http://localhost:3010` and the same `WHATSAPP_GATEWAY_TOKEN`. Without a token the gateway refuses every request.

`server.js` reads the environment and starts the gateway; `gateway.js` holds the sessions and the routes.

## Sessions

One session per id, saved under `./sessions/<id>` (`SESSIONS_DIR`): a business's id for that business's phone, and `platform` for EasAlpha's own phone (owner panel, Settings), which carries login and invitation codes. No code goes through a business's phone.

| State | `status` | `linked` | What happens |
|---|---|---|---|
| No phone | `disconnected` | false | Nothing. `start` asks WhatsApp for codes |
| Code showing | `qr` | false | The first code lasts 60 seconds, each later one 20. After about 160 seconds unscanned the session stops, says why in `last_error`, and its folder is removed |
| Scanned | `connecting` | true | WhatsApp restarts the link once; the gateway opens it again |
| Connected | `connected` | true | Messages go out |
| Connection lost | `connecting` | true | Reconnects by itself after 2, 5, 10, 20, 40, 60 and 120 seconds, then every 5 minutes. A send answers 503 with `retryable: true` and the API tries again |
| Stopped | `disconnected` | true | WhatsApp refused the number (403, 411) or another connection took the link over (440). `start` connects again with the saved link; `logout` removes it |
| Unlinked on the phone | `disconnected` | false | The folder is removed. A new scan is needed |

There is one connection per session: a second `start` while a session is open returns the same one. At boot every scanned session reconnects, and a folder nobody scanned is removed.

The WhatsApp Web version the gateway announces is looked up at most every six hours. A lookup that fails does not replace a version that worked, and is repeated after ten minutes.

## Endpoints (bearer token)

- `GET /health`
- `GET /sessions/:id` answers `{ status, qr, phone, connected_at, last_error, linked }`.
- `POST /sessions/:id/start` and `POST /sessions/:id/logout` answer the same.
- `POST /sessions/:id/send { to, text, document?, key? }` answers `{ ok: true, message_id }`. The optional `document { base64, filename, mimetype }` (a PDF bill, up to 10 MB) is sent with the text as its caption. `key` is the caller's own id for the message: the gateway sends one message for one key, and a repeated request with the same key gets the first one's answer, whether that send is still under way or finished. A send that failed is forgotten and can be tried again. The keys are kept in memory, the last 2,000 for each session.

Errors answer `{ ok: false, retryable, last_error }`. `last_error` is the reason the API shows. `retryable: true` means the same request may work shortly (the linked phone is reconnecting); `false` means it will not (no phone is linked).

## What the gateway reports to the API

With `EASALPHA_API_URL` set, the gateway posts `{ session, events }` to `<EASALPHA_API_URL>/api/v1/webhooks/whatsapp_gateway` with the same token. An event is `{ type: "status", message_id, status: "delivered" | "read" | "failed", at, error? }` for a message this gateway sent, or `{ type: "stop", from }` when someone answers STOP. `failed` means WhatsApp took the message and then refused it; `error` says why. Nothing else from the phone's chats is read, kept or passed on.

- A STOP written while the link was offline (a deploy, a lost connection) is reported when the link is back.
- The ids of the last 2,000 messages each session sent are saved beside its link (`sessions/<id>/easalpha-sent.json`), so a message read after a restart is still reported.
- A request carries at most 200 events. When the API does not take one (it is away for some minutes on every deploy) the gateway tries again after 3, 15, 60 and 120 seconds and then twice after 5 minutes, about 13 minutes in all, before it gives the events up and says so in its log.

## Tests

`npm test` (`node --test`). `gateway.test.js` drives the sessions with a stand-in for WhatsApp; `server.test.js` covers the HTTP layer. No phone and no network are needed. CI runs both.

`scripts/whatsapp-e2e.sh` (repository root, not run by CI) runs this gateway's code with the same stand-in beside the API and a job worker, and follows a message all the way through. See `docs/OPERATIONS.md`, section 4.5.

## Notes

- This links a normal WhatsApp account the way WhatsApp Web does, through Baileys, an unofficial library. WhatsApp can block a number that sends too much. Keep the volume reasonable (receipts, statements, alerts). Bulk sends and campaigns leave a few seconds apart (Settings, WhatsApp, Advanced); for marketing at scale use the Meta Cloud API provider.
- The files under `sessions/` let whoever holds them send as that number and read its new chats. Treat the folder and its backups like a password.
