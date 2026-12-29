// EasAlpha WhatsApp gateway: the sessions and the HTTP routes. server.js starts it from the environment.
// One WhatsApp Web session per id: a business's id for that business's phone, and "platform" for EasAlpha's own
// phone, which carries login and invitation codes. Someone scans a QR code (WhatsApp > Linked devices) and messages
// go out from that number. A scanned session is saved under <root>/<id> and comes back after a restart.
//
// What a session does between "start" and "connected" (29 Dec 2026 review):
//   - One socket per session. A second start while a code is showing or the link is opening returns the same one.
//   - Codes that nobody scans run out after about 160 seconds. The session then stops and says so; it does not ask
//     WhatsApp for codes forever, and an unscanned session is not resumed at boot.
//   - After a scan WhatsApp restarts the link once (515). The session stays "connecting" through that.
//   - A linked phone that loses its connection is reconnected with a growing wait and stays "connecting", so the
//     API keeps its messages waiting instead of dropping them.
import express from "express";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import QRCode from "qrcode";
import makeWASocket, { DisconnectReason, useMultiFileAuthState, fetchLatestBaileysVersion } from "@whiskeysockets/baileys";

export const MAX_DOCUMENT_BYTES = 10 * 1024 * 1024;
const SESSION_ID = /^[A-Za-z0-9_-]{1,64}$/;
const PERSON = "@s.whatsapp.net";
const SENT_IDS_KEPT = 2000;
const EVENTS_PER_POST = 200; // the API takes at most 500 events in one request
const EVENTS_HELD = 10000; // for a later try, across all sessions

// Closes after which reconnecting would only fight or be refused again: the session stops and says why. The saved
// link stays, so Connect again on the screen (a start) or the next restart tries once more without a new scan;
// Disconnect removes the link.
const STOPS = new Map([
  [DisconnectReason.connectionReplaced, "Another connection took over this WhatsApp link. Press Connect again."],
  [DisconnectReason.forbidden, "WhatsApp refused this number (403); it may be blocked. Disconnect it, then link it again or link another number."],
  [DisconnectReason.multideviceMismatch, "WhatsApp refused the link (411). Update WhatsApp on the phone, then disconnect and link it again."],
]);

// The WhatsApp Web version to announce, asked for at most every six hours: every reconnect asking GitHub for it
// gets the gateway rate-limited, and then the library falls back to the old version built into it. A request that
// failed comes back as that built-in version with isLatest false (the library does not throw): it is not kept in
// place of a good one, and the question is asked again after ten minutes. Sessions starting together share one ask.
export function versionSource(ask = fetchLatestBaileysVersion, { now = Date.now, keep = 6 * 3600 * 1000, retry = 10 * 60 * 1000 } = {}) {
  let known = { until: 0, version: undefined };
  let asking = null;
  return function waVersion() {
    if (now() < known.until) return Promise.resolve(known.version);
    asking ||= (async () => {
      const r = await Promise.resolve().then(ask).catch(() => null);
      known = r?.isLatest && r.version ? { until: now() + keep, version: r.version } : { until: now() + retry, version: known.version || r?.version };
      return known.version;
    })().finally(() => {
      asking = null;
    });
    return asking;
  };
}
const waVersion = versionSource();

// WhatsApp took a message and then refused it (an error in its acknowledgement). 463, or a second value beside the
// code: the number may not write to people it has no chat with yet, WhatsApp's penalty for writing to strangers.
function refusal(params) {
  const [code, more] = Array.isArray(params) ? params : [];
  if (String(code) === "463" || more) return `WhatsApp refused this message (${code}): it has restricted this number from writing to people it has no chat with yet. Send less from this number, and wait before trying again.`;
  return `WhatsApp refused this message${code ? ` (${code})` : ""}.`;
}

// Opens the real connection to WhatsApp for one session. Tests pass their own.
export async function baileysConnect({ id, dir, log }) {
  const { state, saveCreds } = await useMultiFileAuthState(dir);
  const sock = makeWASocket({ auth: state, version: await waVersion(), printQRInTerminal: false, logger: log.child({ id }, { level: "warn" }),
                              browser: ["EasAlpha", "Chrome", "1.0"], syncFullHistory: false, markOnlineOnConnect: false });
  sock.ev.on("creds.update", saveCreds);
  return sock;
}

const digits = (jid) => String(jid || "").split("@")[0].split(":")[0].replace(/\D/g, "");

// eventRetryDelays: how long what the phone said waits for the API, about 13 minutes in all. The API is away for
// several minutes on every deploy (it migrates before it listens), and a STOP heard meanwhile must not be lost.
export function createGateway({ root, token = "", apiUrl = "", log, connect = baileysConnect, retryDelays = [2000, 5000, 10000, 20000, 40000, 60000, 120000, 300000],
                                restartDelay = 500, eventDelay = 500, eventRetryDelays = [3000, 15000, 60000, 120000, 300000, 300000], sentSaveDelay = 1000, fetchImpl = fetch }) {
  fs.mkdirSync(root, { recursive: true });
  apiUrl = String(apiUrl || "").replace(/\/+$/, "");
  const sessions = new Map(); // id -> the record below
  const dirOf = (id) => path.join(root, id);
  const sentFile = (id) => path.join(dirOf(id), "easalpha-sent.json");

  function session(id) {
    let s = sessions.get(id);
    if (!s) {
      // linked: a phone was scanned and its credentials are saved. gen: which socket's events count; a socket that
      // was replaced or disconnected keeps talking for a moment and must not change the session any more.
      // sent: the ids of the messages this gateway sent (kept beside the saved link, so a restart does not forget
      // them). handed: message key -> its send, so the same message is not sent twice.
      s = { id, status: "disconnected", qr: null, phone: null, connectedAt: null, lastError: null, linked: false,
            sock: null, gen: 0, starting: null, retryTimer: null, attempt: 0, sent: loadSent(id), sentTimer: null, handed: new Map() };
      sessions.set(id, s);
    }
    return s;
  }

  const view = (s) => ({ status: s?.status || "disconnected", qr: s?.qr || null, phone: s?.phone || null, connected_at: s?.connectedAt || null,
                         last_error: s?.lastError || null, linked: !!s?.linked });

  function savedLink(id) {
    try {
      return !!JSON.parse(fs.readFileSync(path.join(dirOf(id), "creds.json"), "utf8")).me?.id;
    } catch {
      return false;
    }
  }

  // A folder that cannot be removed (owned by someone else) is said and left: it must not stop the gateway.
  function removeDir(id) {
    try {
      fs.rmSync(dirOf(id), { recursive: true, force: true });
    } catch (e) {
      log.warn({ id, err: e.message }, "could not remove the session folder");
    }
  }

  function quietEnd(sock) {
    try {
      const done = sock?.end?.(undefined);
      done?.catch?.(() => {});
    } catch { /* already gone */ }
  }

  // Nothing of the link is kept: no saved credentials, so no resume at boot and nothing to reconnect.
  function forget(s, message) {
    clearTimeout(s.sentTimer);
    s.sentTimer = null;
    s.sent.clear();
    s.handed.clear();
    removeDir(s.id);
    Object.assign(s, { status: "disconnected", qr: null, phone: null, connectedAt: null, linked: false, lastError: message, attempt: 0 });
  }

  function again(s, delay) {
    clearTimeout(s.retryTimer);
    s.retryTimer = setTimeout(() => {
      s.retryTimer = null;
      start(s.id, { byHand: false }).catch(() => {});
    }, delay);
    s.retryTimer.unref?.();
  }

  // byHand: someone pressed Start pairing, so the old error goes and the waits begin again. The gateway's own
  // reconnects keep both.
  function start(id, { byHand = true } = {}) {
    const s = session(id);
    if (s.starting) return s.starting;
    if (s.sock) return Promise.resolve(s); // connected, showing a code or opening the link already
    clearTimeout(s.retryTimer);
    s.retryTimer = null;
    if (byHand) Object.assign(s, { lastError: null, attempt: 0 });
    Object.assign(s, { status: "connecting", qr: null });
    const gen = ++s.gen;
    s.starting = (async () => {
      try {
        const sock = await connect({ id, dir: dirOf(id), log });
        if (s.gen !== gen) {
          quietEnd(sock); // disconnected while it was opening
          return s;
        }
        s.sock = sock;
        listen(s, sock, gen);
      } catch (e) {
        if (s.gen === gen) lost(s, null, e.message);
      }
      return s;
    })().finally(() => {
      s.starting = null;
    });
    return s.starting;
  }

  function listen(s, sock, gen) {
    const live = () => s.gen === gen && s.sock === sock;
    // An error in one session's handler must stay in that session: thrown out of an event it would be an unhandled
    // rejection, which stops the whole gateway and every linked phone with it.
    const on = (name, fn) => sock.ev.on(name, (arg) => {
      if (!live()) return;
      Promise.resolve().then(() => fn(arg)).catch((err) => log.error({ id: s.id, event: name, err: err?.message }, "event handler failed"));
    });
    on("connection.update", (u) => onConnection(s, sock, u, live));
    on("messages.update", (updates) => onReceipts(s, updates));
    on("messages.upsert", (m) => onIncoming(s, sock, m));
  }

  async function onConnection(s, sock, u, live) {
    if (u.qr) {
      const image = await QRCode.toDataURL(u.qr, { margin: 1, width: 280 });
      if (live() && s.status !== "connected") Object.assign(s, { status: "qr", qr: image });
    }
    if (!live()) return;
    // Scanned. WhatsApp closes the link next and wants it opened again with the new credentials.
    if (u.isNewLogin) Object.assign(s, { status: "connecting", qr: null, linked: true, lastError: null });
    if (u.connection === "open") {
      const jid = sock.user?.id || "";
      Object.assign(s, { status: "connected", qr: null, lastError: null, linked: true, attempt: 0, connectedAt: new Date().toISOString(),
                         phone: jid ? `+${digits(jid)}` : null });
      log.info({ id: s.id }, "connected");
    }
    if (u.connection === "close") closed(s, sock, u.lastDisconnect?.error);
  }

  function closed(s, sock, error) {
    const code = error?.output?.statusCode;
    // s.linked, not only sock.user: Baileys 7.0.0-rc14 copied the socket when it made it, so on the socket that
    // showed the code user stayed empty after the scan. Read alone it called every scan "not scanned", and the link
    // the phone had just made was thrown away at the restart WhatsApp asks for (515). 7.3.1 keeps user live; the
    // session's own record of the scan does not depend on which.
    const scanned = s.linked || !!sock.user?.id;
    s.sock = null;
    s.qr = null;
    log.warn({ id: s.id, code, scanned }, "closed");
    if (code === DisconnectReason.loggedOut) return forget(s, "The phone unlinked this device. Start pairing to link it again.");
    if (!scanned) {
      const ranOut = /QR refs/i.test(error?.message || "");
      return forget(s, ranOut ? "The code ran out before it was scanned. Start pairing for a new one." : `WhatsApp closed the pairing${code ? ` (${code})` : ""}. Start pairing again.`);
    }
    s.linked = true;
    if (code === DisconnectReason.restartRequired) {
      Object.assign(s, { status: "connecting", lastError: null });
      return again(s, restartDelay);
    }
    if (STOPS.has(code)) return Object.assign(s, { status: "disconnected", lastError: STOPS.get(code) });
    lost(s, code);
  }

  // A linked phone's connection is gone (or could not be opened): wait, then open it again. The wait grows.
  function lost(s, code, detail) {
    if (!s.linked) return Object.assign(s, { status: "disconnected", lastError: detail || "Could not start pairing. Try again." });
    const delay = retryDelays[Math.min(s.attempt, retryDelays.length - 1)];
    s.attempt += 1;
    Object.assign(s, { status: "connecting", lastError: `The connection to WhatsApp closed${code ? ` (${code})` : ""}${detail ? `: ${detail}` : ""}. Reconnecting.` });
    again(s, delay);
  }

  async function logout(id) {
    const s = session(id);
    clearTimeout(s.retryTimer);
    s.retryTimer = null;
    const sock = s.sock;
    s.gen += 1; // whatever that socket says from here on is ignored
    s.sock = null;
    if (s.starting) await s.starting.catch(() => {});
    if (sock) {
      try { await sock.logout(); } catch { /* not connected: the phone drops the device on its own later */ }
      quietEnd(sock);
    }
    forget(s, null);
    return s;
  }

  // At boot: every scanned session reconnects without a new scan. A folder nobody scanned is removed.
  function resume() {
    for (const id of fs.readdirSync(root, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name)) {
      if (!SESSION_ID.test(id)) continue; // not a session: left alone
      if (!savedLink(id)) {
        removeDir(id);
        continue;
      }
      session(id).linked = true;
      start(id, { byHand: false }).catch(() => {});
    }
  }

  // ---- what the phone tells us: delivered and read, and a customer answering STOP ----

  function loadSent(id) {
    try {
      return new Set(JSON.parse(fs.readFileSync(sentFile(id), "utf8")).slice(-SENT_IDS_KEPT).map(String));
    } catch {
      return new Set(); // none yet
    }
  }

  // Written a moment after the last send, not once for every message of a bulk send.
  function saveSent(s) {
    if (s.sentTimer) return;
    s.sentTimer = setTimeout(() => {
      s.sentTimer = null;
      try {
        if (fs.existsSync(dirOf(s.id))) fs.writeFileSync(sentFile(s.id), JSON.stringify([...s.sent]));
      } catch (e) {
        log.warn({ id: s.id, err: e.message }, "could not save the sent message ids");
      }
    }, sentSaveDelay);
    s.sentTimer.unref?.();
  }

  // Kept across restarts: a deploy restarts the gateway, and a message read after it was reported as nothing,
  // because its id was forgotten, so it stayed "sent" or "delivered" in the Send Logs for good.
  function remember(s, messageId) {
    if (!messageId) return;
    s.sent.add(messageId);
    if (s.sent.size > SENT_IDS_KEPT) s.sent.delete(s.sent.values().next().value);
    saveSent(s);
  }

  // One message for one key (the API's id of the message). The API tries again when an answer did not come back in
  // time; that try gets the first one's answer, still under way or finished, and the customer gets one message. A
  // send that failed is forgotten, so it can be tried again.
  function handOver(s, key, send) {
    if (!key) return send();
    const had = s.handed.get(key);
    if (had) return had;
    const sending = send();
    s.handed.set(key, sending);
    if (s.handed.size > SENT_IDS_KEPT) s.handed.delete(s.handed.keys().next().value);
    sending.catch(() => {
      if (s.handed.get(key) === sending) s.handed.delete(key);
    });
    return sending;
  }

  // Only for messages this gateway sent: the phone's other chats are none of EasAlpha's business. Status 0 is
  // WhatsApp refusing a message after it took it; unreported, such a message read "sent" for good.
  function onReceipts(s, updates) {
    for (const { key, update } of updates || []) {
      if (!key?.fromMe || !s.sent.has(key.id)) continue;
      const status = update?.status === 0 ? "failed" : update?.status === 3 ? "delivered" : update?.status >= 4 ? "read" : null;
      if (!status) continue;
      const event = { type: "status", message_id: key.id, status, at: Number(update.messageTimestamp) || Math.floor(Date.now() / 1000) };
      if (status === "failed") event.error = refusal(update.messageStubParameters);
      tell(s.id, event);
    }
  }

  // The linked phone receives every chat of that number. Nothing is read or kept but one word from one person: STOP.
  async function onIncoming(s, sock, { messages, type } = {}) {
    // "notify": a message arriving now. "append": one WhatsApp held while this link was offline (a deploy, a lost
    // connection) and hands over at the reconnect; left out, a STOP sent in that time did nothing. Old chats come
    // another way (history sync) and are never looked at.
    if (type !== "notify" && type !== "append") return;
    for (const m of messages || []) {
      const from = m.key?.remoteJid || "";
      if (m.key?.fromMe || !(from.endsWith(PERSON) || from.endsWith("@lid"))) continue;
      const text = String(m.message?.conversation || m.message?.extendedTextMessage?.text || "").trim().toUpperCase();
      if (text !== "STOP") continue;
      const phone = await phoneOf(sock, m.key);
      if (phone) tell(s.id, { type: "stop", from: phone });
      else log.warn({ id: s.id }, "STOP from a sender whose number WhatsApp did not give");
    }
  }

  // WhatsApp may name the sender by a hidden id (@lid) and give the number beside it, or keep it in its own table.
  async function phoneOf(sock, key) {
    for (const jid of [key.remoteJid, key.remoteJidAlt]) if (jid?.endsWith(PERSON)) return digits(jid);
    try {
      const pn = await sock.signalRepository?.lidMapping?.getPNForLID?.(key.remoteJid);
      if (pn) return digits(pn);
    } catch { /* not known */ }
    return null;
  }

  const outbox = new Map(); // session id -> { events, timer }
  let held = 0; // events waiting for a later try
  function tell(id, event) {
    if (!apiUrl) return;
    let box = outbox.get(id);
    if (!box) outbox.set(id, (box = { events: [], timer: null }));
    box.events.push(event);
    if (box.timer) return;
    box.timer = setTimeout(() => {
      box.timer = null;
      // A phone back after a gap hands over hundreds of receipts at once: no request carries more than the API reads.
      while (box.events.length) post(id, box.events.splice(0, EVENTS_PER_POST), 0);
    }, eventDelay);
    box.timer.unref?.();
  }

  async function post(id, events, attempt) {
    try {
      const res = await fetchImpl(`${apiUrl}/api/v1/webhooks/whatsapp_gateway`, {
        method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ session: id, events }), signal: AbortSignal.timeout(10000),
      });
      if (res.status >= 500) throw new Error(`the API answered ${res.status}`);
      if (!res.ok) log.warn({ id, status: res.status }, "the API refused gateway events");
    } catch (e) {
      if (attempt >= eventRetryDelays.length || held + events.length > EVENTS_HELD) return log.warn({ id, events: events.length, err: e.message }, "gateway events dropped: the API did not take them");
      held += events.length;
      const timer = setTimeout(() => {
        held -= events.length;
        post(id, events, attempt + 1);
      }, eventRetryDelays[attempt]);
      timer.unref?.();
    }
  }

  // ---- HTTP ----

  const sameToken = (header) => {
    const a = crypto.createHash("sha256").update(String(header || "")).digest();
    const b = crypto.createHash("sha256").update(`Bearer ${token}`).digest();
    return crypto.timingSafeEqual(a, b);
  };
  const fail = (res, status, message, retryable = false) => res.status(status).json({ ok: false, retryable, last_error: message });
  const route = (fn) => (req, res, next) => Promise.resolve(fn(req, res)).catch(next);

  const app = express();
  // Before the body is read: with no token set the gateway answers nobody (it used to answer everybody).
  app.use((req, res, next) => {
    if (!token) return fail(res, 401, "WHATSAPP_GATEWAY_TOKEN is not set on the gateway, so it answers nobody");
    if (!sameToken(req.headers.authorization)) return fail(res, 401, "The gateway token does not match WHATSAPP_GATEWAY_TOKEN");
    next();
  });
  // A document comes inline as base64 (4 bytes for every 3), so the body limit covers the largest one plus the text.
  app.use(express.json({ limit: Math.ceil(MAX_DOCUMENT_BYTES / 3) * 4 + 1024 * 1024 }));
  app.param("id", (req, res, next, id) => (SESSION_ID.test(id) ? next() : fail(res, 400, "bad session id")));

  app.get("/health", (_req, res) => res.json({ ok: true, sessions: sessions.size, connected: [...sessions.values()].filter((s) => s.status === "connected").length }));
  app.get("/sessions/:id", (req, res) => res.json(view(sessions.get(req.params.id))));
  app.post("/sessions/:id/start", route(async (req, res) => res.status(202).json(view(await start(req.params.id)))));
  app.post("/sessions/:id/logout", route(async (req, res) => res.json(view(await logout(req.params.id)))));
  // retryable tells the API whether to try again later (the linked phone is reconnecting) or to give up (no phone).
  app.post("/sessions/:id/send", route(async (req, res) => {
    const s = sessions.get(req.params.id);
    if (!s || (!s.linked && s.status !== "connected")) return fail(res, 409, "No phone is linked. Scan the QR code in Settings, WhatsApp.");
    if (s.status !== "connected" || !s.sock) return fail(res, 503, s.status === "connecting" ? "The linked phone is reconnecting to WhatsApp." : s.lastError || "The linked phone is not connected.", s.status === "connecting");
    const to = String(req.body?.to || "").replace(/\D/g, "");
    const text = String(req.body?.text || "").slice(0, 4000);
    if (!to || !text) return fail(res, 400, "to and text are required");
    // Optional document (a customer bill PDF): { base64, filename, mimetype }; the text becomes its caption.
    const doc = req.body?.document;
    let content = { text };
    if (doc && doc.base64) {
      const buf = Buffer.from(String(doc.base64), "base64");
      if (!buf.length || buf.length > MAX_DOCUMENT_BYTES) return fail(res, 400, "document must be between 1 byte and 10 MB");
      content = { document: buf, mimetype: String(doc.mimetype || "application/pdf"), fileName: String(doc.filename || "document.pdf").slice(0, 120), caption: text };
    }
    const sock = s.sock;
    try {
      const messageId = await handOver(s, String(req.body?.key || "").slice(0, 80), async () => {
        const sent = await sock.sendMessage(`${to}${PERSON}`, content);
        remember(s, sent?.key?.id);
        return sent?.key?.id || null;
      });
      res.json({ ok: true, message_id: messageId });
    } catch (e) {
      fail(res, 502, e.message, true);
    }
  }));
  // The API reads the reason from last_error.
  app.use((err, _req, res, _next) => fail(res, err.status || 400, err.type === "entity.too.large" ? "document must be at most 10 MB" : err.message));

  // Before the process ends: the ids not written yet.
  function flush() {
    for (const s of sessions.values()) {
      if (!s.sentTimer) continue;
      clearTimeout(s.sentTimer);
      s.sentTimer = null;
      try {
        if (fs.existsSync(dirOf(s.id))) fs.writeFileSync(sentFile(s.id), JSON.stringify([...s.sent]));
      } catch { /* the next start reports fewer receipts */ }
    }
  }

  return { app, sessions, start, logout, resume, view, flush };
}
