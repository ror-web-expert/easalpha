import { test } from "node:test";
import assert from "node:assert/strict";
import { EventEmitter, once } from "node:events";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import pino from "pino";
import { createGateway, versionSource } from "./gateway.js";

// The gateway with a pretend WhatsApp: each "connect" hands back a socket the test drives, so what a session does
// on a scan, an expired code, a lost connection and a second start is checked without a phone.
const log = pino({ level: "silent" });
const tick = (ms = 25) => new Promise((r) => setTimeout(r, ms));
// The first QR picture takes longer to draw than the later ones, so the tests wait for it instead of guessing a time.
async function until(check, ms = 2000) {
  const end = Date.now() + ms;
  while (!check() && Date.now() < end) await tick(5);
}
const closeWith = (statusCode, message = "closed") => ({ connection: "close", lastDisconnect: { error: Object.assign(new Error(message), { output: { statusCode } }) } });
const ME = "923001112233:7@s.whatsapp.net";

function harness({ lids = {}, apiUrl = "http://api.test", token = "t", failConnect = null, root = fs.mkdtempSync(path.join(os.tmpdir(), "easalpha-gw-")), api = () => 200, eventRetryDelays = [5] } = {}) {
  const socks = [];
  const posted = [];
  const connect = async ({ id, dir }) => {
    if (failConnect?.()) throw new Error("no network");
    fs.mkdirSync(dir, { recursive: true });
    const sock = {
      id, ev: new EventEmitter(), user: null, sent: [], ended: 0, loggedOut: 0,
      end() { this.ended += 1; },
      async logout() { this.loggedOut += 1; },
      // hold: a send WhatsApp is slow to take (the test lets it go); failNext: one send that fails.
      hold: null, failNext: false,
      async sendMessage(jid, content) {
        this.sent.push({ jid, content });
        const n = this.sent.length;
        if (this.hold) await this.hold;
        if (this.failNext) { this.failNext = false; throw new Error("WhatsApp did not take it"); }
        return { key: { id: `MSG${n}` } };
      },
      signalRepository: { lidMapping: { getPNForLID: async (lid) => lids[lid] || null } },
    };
    socks.push(sock);
    return sock;
  };
  // api: the status the API answers with for the nth request (a function), so a test can have it away for a while.
  const fetchImpl = async (url, init) => {
    posted.push({ url, auth: init.headers.Authorization, body: JSON.parse(init.body) });
    const status = api(posted.length);
    if (!status) throw new Error("connection refused");
    return { ok: status < 400, status };
  };
  const gw = createGateway({ root, token, apiUrl, log, connect, retryDelays: [30, 60], restartDelay: 5, eventDelay: 5, eventRetryDelays, sentSaveDelay: 5, fetchImpl });
  return { gw, root, socks, posted, last: () => socks.at(-1), done: () => fs.rmSync(root, { recursive: true, force: true }) };
}

// A session with a scanned, connected phone.
async function linked(h, id = "biz1") {
  await h.gw.start(id);
  const sock = h.last();
  sock.user = { id: ME };
  sock.ev.emit("connection.update", { connection: "open" });
  await tick();
  return sock;
}

async function serve(h) {
  const server = h.gw.app.listen(0);
  await once(server, "listening");
  const base = `http://127.0.0.1:${server.address().port}`;
  const call = (method, url, body, token = "t") => fetch(`${base}${url}`, { method, headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` }, body: body ? JSON.stringify(body) : undefined });
  return { call, close: () => server.close() };
}

test("a second start while pairing keeps the one connection", async () => {
  const h = harness();
  const [a, b] = await Promise.all([h.gw.start("biz1"), h.gw.start("biz1")]);
  assert.equal(a, b);
  h.last().ev.emit("connection.update", { qr: "code-1" });
  await until(() => h.gw.view(a).status === "qr");
  assert.equal(h.gw.view(a).status, "qr");
  assert.match(h.gw.view(a).qr, /^data:image\/png;base64,/);
  await h.gw.start("biz1"); // Start pairing pressed again while the code shows
  assert.equal(h.socks.length, 1);
  h.done();
});

test("codes nobody scans run out: the session stops, says so and keeps nothing", async () => {
  const h = harness();
  const s = await h.gw.start("biz1");
  h.last().ev.emit("connection.update", { qr: "code-1" });
  await tick();
  h.last().ev.emit("connection.update", closeWith(408, "QR refs attempts ended"));
  await tick(120); // longer than every reconnect wait
  assert.deepEqual({ ...h.gw.view(s), qr: null }, { status: "disconnected", qr: null, phone: null, connected_at: null, linked: false, last_error: "The code ran out before it was scanned. Start pairing for a new one." });
  assert.equal(h.socks.length, 1, "no new connection is opened by itself");
  assert.equal(fs.existsSync(path.join(h.root, "biz1")), false);
  await h.gw.start("biz1"); // the owner asks for a new code
  assert.equal(h.socks.length, 2);
  assert.equal(h.gw.view(s).last_error, null);
  h.done();
});

test("after a scan the link restarts once and the session stays connecting until it is connected", async () => {
  const h = harness();
  const s = await h.gw.start("biz1");
  const first = h.last();
  first.ev.emit("connection.update", { qr: "code-1" });
  await tick();
  // first.user stays empty, the harder case: Baileys 7.0.0-rc14 copied the socket when it made it, so the socket
  // that showed the code never learned who scanned it. The gateway must not need it.
  first.ev.emit("connection.update", { isNewLogin: true, qr: undefined });
  first.ev.emit("connection.update", closeWith(515, "Stream Errored (restart required)"));
  await tick(2);
  assert.deepEqual([h.gw.view(s).status, h.gw.view(s).linked, h.gw.view(s).last_error], ["connecting", true, null], "never disconnected in between");
  assert.equal(fs.existsSync(path.join(h.root, "biz1")), true, "the link the phone just made is kept");
  await tick(40);
  assert.equal(h.socks.length, 2, "opened again by itself");
  h.last().user = { id: ME };
  h.last().ev.emit("connection.update", { connection: "open" });
  await tick();
  assert.deepEqual([h.gw.view(s).status, h.gw.view(s).phone, h.gw.view(s).linked], ["connected", "+923001112233", true]);
  assert.ok(h.gw.view(s).connected_at);
  h.done();
});

test("a linked phone that loses its connection is reconnected and stays connecting, with a growing wait", async () => {
  const h = harness();
  const s = (await h.gw.start("biz1"));
  const sock = await linked(h);
  sock.ev.emit("connection.update", closeWith(428, "Connection Terminated"));
  await tick(5);
  assert.deepEqual([h.gw.view(s).status, h.gw.view(s).linked], ["connecting", true]);
  assert.match(h.gw.view(s).last_error, /closed \(428\)\. Reconnecting/);
  assert.equal(h.socks.length, 1);
  await tick(45); // first wait: 30 ms
  assert.equal(h.socks.length, 2);
  h.last().user = { id: ME };
  h.last().ev.emit("connection.update", closeWith(503, "Service Unavailable"));
  await tick(40); // second wait is 60 ms: not yet
  assert.equal(h.socks.length, 2);
  await tick(50);
  assert.equal(h.socks.length, 3);
  h.last().user = { id: ME };
  h.last().ev.emit("connection.update", { connection: "open" });
  await tick();
  assert.deepEqual([h.gw.view(s).status, h.gw.view(s).last_error], ["connected", null]);
  h.done();
});

test("the phone unlinking the device forgets the session; a takeover stops it without a fight", async () => {
  const h = harness();
  const s = await h.gw.start("biz1");
  (await linked(h)).ev.emit("connection.update", closeWith(401, "Stream Errored (conflict)"));
  await tick(120);
  assert.deepEqual([h.gw.view(s).status, h.gw.view(s).linked, h.gw.view(s).phone], ["disconnected", false, null]);
  assert.match(h.gw.view(s).last_error, /unlinked this device/);
  assert.equal(h.socks.length, 1);

  const t = await h.gw.start("biz2");
  (await linked(h, "biz2")).ev.emit("connection.update", closeWith(440, "Stream Errored (conflict)"));
  await tick(120);
  assert.deepEqual([h.gw.view(t).status, h.gw.view(t).linked], ["disconnected", true]);
  assert.match(h.gw.view(t).last_error, /Another connection took over/);
  assert.equal(h.socks.length, 2, "no reconnect after a takeover");
  h.done();
});

test("disconnect ends the connection, and what that old connection says afterwards changes nothing", async () => {
  const h = harness();
  const s = await h.gw.start("biz1");
  const sock = await linked(h);
  await h.gw.logout("biz1");
  assert.deepEqual([sock.loggedOut, sock.ended], [1, 1]);
  sock.ev.emit("connection.update", closeWith(428));
  sock.ev.emit("connection.update", { qr: "late-code" });
  await tick(120);
  assert.deepEqual(h.gw.view(s), { status: "disconnected", qr: null, phone: null, connected_at: null, last_error: null, linked: false });
  assert.equal(h.socks.length, 1);
  assert.equal(fs.existsSync(path.join(h.root, "biz1")), false);
  h.done();
});

test("a start that fails with no phone linked is said; with a phone linked it is tried again", async () => {
  let fail = true;
  const h = harness({ failConnect: () => fail });
  const s = await h.gw.start("biz1");
  assert.deepEqual([h.gw.view(s).status, h.gw.view(s).last_error], ["disconnected", "no network"]);
  fail = false;
  const sock = await linked(h);
  fail = true;
  sock.ev.emit("connection.update", closeWith(408, "Connection was lost"));
  await tick(60); // the first reconnect fails to open
  assert.equal(h.gw.view(s).status, "connecting");
  fail = false;
  await tick(90);
  assert.equal(h.socks.length, 2, "tried again and opened");
  h.done();
});

test("at boot a scanned session is resumed and an unscanned folder is removed", async () => {
  const h = harness();
  for (const [id, creds] of [["scanned", { me: { id: ME } }], ["unscanned", { noiseKey: {} }], ["empty", null]]) {
    fs.mkdirSync(path.join(h.root, id));
    if (creds) fs.writeFileSync(path.join(h.root, id, "creds.json"), JSON.stringify(creds));
  }
  fs.mkdirSync(path.join(h.root, "lost+found")); // not a session: left alone
  h.gw.resume();
  await tick();
  assert.deepEqual(h.socks.map((s) => s.id), ["scanned"]);
  assert.deepEqual(fs.readdirSync(h.root).sort(), ["lost+found", "scanned"]);
  assert.deepEqual([h.gw.view(h.gw.sessions.get("scanned")).status, h.gw.view(h.gw.sessions.get("scanned")).linked], ["connecting", true]);
  h.done();
});

test("send: connected sends, a reconnecting phone asks to retry, no phone does not", async () => {
  const h = harness();
  const http = await serve(h);
  const none = await http.call("POST", "/sessions/biz1/send", { to: "+92 300 1234567", text: "Hi" });
  assert.deepEqual([none.status, await none.json()], [409, { ok: false, retryable: false, last_error: "No phone is linked. Scan the QR code in Settings, WhatsApp." }]);

  const sock = await linked(h);
  const ok = await http.call("POST", "/sessions/biz1/send", { to: "+92 300 1234567", text: "Hi" });
  assert.deepEqual([ok.status, await ok.json()], [200, { ok: true, message_id: "MSG1" }]);
  assert.deepEqual(sock.sent[0], { jid: "923001234567@s.whatsapp.net", content: { text: "Hi" } });

  sock.ev.emit("connection.update", closeWith(428));
  await tick(5);
  const wait = await http.call("POST", "/sessions/biz1/send", { to: "923001234567", text: "Hi" });
  assert.deepEqual([wait.status, await wait.json()], [503, { ok: false, retryable: true, last_error: "The linked phone is reconnecting to WhatsApp." }]);

  const status = await (await http.call("GET", "/sessions/biz1")).json();
  assert.deepEqual([status.status, status.linked], ["connecting", true]);
  http.close();
  h.done();
});

test("delivered and read are reported to the API for messages this gateway sent, and only for those", async () => {
  const h = harness();
  const http = await serve(h);
  const sock = await linked(h);
  await http.call("POST", "/sessions/biz1/send", { to: "923001234567", text: "Hi" });
  sock.ev.emit("messages.update", [
    { key: { id: "MSG1", fromMe: true, remoteJid: "923001234567@s.whatsapp.net" }, update: { status: 3, messageTimestamp: 1798400000 } },
    { key: { id: "MSG1", fromMe: true, remoteJid: "923001234567@s.whatsapp.net" }, update: { status: 4, messageTimestamp: 1798400060 } },
    { key: { id: "MSG1", fromMe: true }, update: { status: 2 } }, // only reached WhatsApp's server
    { key: { id: "SOMEONE-ELSES", fromMe: true }, update: { status: 4 } }, // the owner's own chat
    { key: { id: "MSG1", fromMe: false }, update: { status: 4 } },
  ]);
  await tick(40);
  assert.equal(h.posted.length, 1);
  assert.deepEqual(h.posted[0], { url: "http://api.test/api/v1/webhooks/whatsapp_gateway", auth: "Bearer t", body: { session: "biz1", events: [
    { type: "status", message_id: "MSG1", status: "delivered", at: 1798400000 },
    { type: "status", message_id: "MSG1", status: "read", at: 1798400060 },
  ] } });
  http.close();
  h.done();
});

test("a customer answering STOP is reported with their number; nothing else of the phone's chats is", async () => {
  const h = harness({ lids: { "111@lid": "923005550002@s.whatsapp.net" } });
  const sock = await linked(h);
  const msg = (key, text, extra = {}) => ({ key: { fromMe: false, ...key }, message: { conversation: text, ...extra } });
  sock.ev.emit("messages.upsert", { type: "notify", messages: [
    msg({ remoteJid: "923005550001@s.whatsapp.net" }, " stop "),
    msg({ remoteJid: "111@lid" }, "STOP"), // number from WhatsApp's own table
    msg({ remoteJid: "222@lid", remoteJidAlt: "923005550003:2@s.whatsapp.net" }, "Stop"), // number given beside the hidden id
    { key: { fromMe: false, remoteJid: "923005550004@s.whatsapp.net" }, message: { extendedTextMessage: { text: "STOP" } } },
    msg({ remoteJid: "333@lid" }, "STOP"), // number unknown: nothing to report
    msg({ remoteJid: "923005550005@s.whatsapp.net" }, "please stop sending the bill at night"),
    msg({ remoteJid: "12345-678@g.us", participant: "923005550006@s.whatsapp.net" }, "STOP"), // a group
    msg({ remoteJid: "923005550007@s.whatsapp.net", fromMe: true }, "STOP"), // the owner wrote it
  ] });
  // Held by WhatsApp while this link was offline (a deploy, a lost connection) and handed over at the reconnect.
  sock.ev.emit("messages.upsert", { type: "append", messages: [msg({ remoteJid: "923005550008@s.whatsapp.net" }, "STOP"), msg({ remoteJid: "923005550009@s.whatsapp.net", fromMe: true }, "STOP")] });
  sock.ev.emit("messages.upsert", { type: "prepend", messages: [msg({ remoteJid: "923005550010@s.whatsapp.net" }, "STOP")] }); // not a new message
  await tick(40);
  const events = h.posted.flatMap((p) => p.body.events);
  assert.ok(events.every((e) => e.type === "stop"));
  assert.deepEqual(events.map((e) => e.from).sort(), ["923005550001", "923005550002", "923005550003", "923005550004", "923005550008"]); // the two batches are read side by side
  h.done();
});

test("a message WhatsApp refuses after taking it is reported as failed, with the reason", async () => {
  const h = harness();
  const http = await serve(h);
  const sock = await linked(h);
  for (const to of ["923001234567", "923001234568"]) await http.call("POST", "/sessions/biz1/send", { to, text: "Hi" });
  sock.ev.emit("messages.update", [
    { key: { id: "MSG1", fromMe: true, remoteJid: "923001234567@s.whatsapp.net" }, update: { status: 0, messageStubParameters: ["463"] } },
    { key: { id: "MSG2", fromMe: true, remoteJid: "923001234568@s.whatsapp.net" }, update: { status: 0, messageStubParameters: ["479"] } },
    { key: { id: "NOT-OURS", fromMe: true }, update: { status: 0, messageStubParameters: ["463"] } },
    { key: { id: "MSG2", fromMe: true }, update: {} }, // no status at all is not a refusal
  ]);
  await tick(40);
  const events = h.posted.flatMap((p) => p.body.events);
  assert.deepEqual(events.map((e) => [e.type, e.message_id, e.status]), [["status", "MSG1", "failed"], ["status", "MSG2", "failed"]]);
  assert.match(events[0].error, /^WhatsApp refused this message \(463\): it has restricted this number from writing to people it has no chat with yet\./);
  assert.equal(events[1].error, "WhatsApp refused this message (479).");
  http.close();
  h.done();
});

test("one message for one key: a repeated try gets the first try's answer, and a failed send can be tried again", async () => {
  const h = harness();
  const http = await serve(h);
  const sock = await linked(h);
  const send = (key) => http.call("POST", "/sessions/biz1/send", { to: "923001234567", text: "Your bill", key }).then(async (r) => [r.status, await r.json()]);

  // WhatsApp is slow: the API gives up waiting and tries again while the first send is still under way.
  let release;
  sock.hold = new Promise((r) => { release = r; });
  const first = send("m-1");
  await until(() => sock.sent.length === 1);
  const again = send("m-1");
  await tick(30);
  assert.equal(sock.sent.length, 1, "the second try did not send a second message");
  release();
  sock.hold = null;
  assert.deepEqual(await first, [200, { ok: true, message_id: "MSG1" }]);
  assert.deepEqual(await again, [200, { ok: true, message_id: "MSG1" }]);
  // A try after the first one finished (its answer was lost on the way): the same answer, nothing sent.
  assert.deepEqual(await send("m-1"), [200, { ok: true, message_id: "MSG1" }]);
  assert.equal(sock.sent.length, 1);

  // Another message, and one with no key, are sent as usual.
  assert.deepEqual(await send("m-2"), [200, { ok: true, message_id: "MSG2" }]);
  assert.deepEqual(await send(undefined), [200, { ok: true, message_id: "MSG3" }]);
  assert.deepEqual(await send(undefined), [200, { ok: true, message_id: "MSG4" }]);

  // A send that failed is not remembered: the next try sends.
  sock.failNext = true;
  assert.deepEqual(await send("m-3"), [502, { ok: false, retryable: true, last_error: "WhatsApp did not take it" }]);
  assert.deepEqual(await send("m-3"), [200, { ok: true, message_id: "MSG6" }]);
  assert.equal(sock.sent.length, 6);
  http.close();
  h.done();
});

test("many receipts at once go to the API in requests of at most 200", async () => {
  const h = harness();
  const http = await serve(h);
  const sock = await linked(h);
  for (let i = 0; i < 450; i += 1) await http.call("POST", "/sessions/biz1/send", { to: "923001234567", text: "Hi" });
  sock.ev.emit("messages.update", Array.from({ length: 450 }, (_, i) => ({ key: { id: `MSG${i + 1}`, fromMe: true }, update: { status: 3, messageTimestamp: 1798400000 } })));
  await until(() => h.posted.length === 3);
  await tick(20);
  assert.deepEqual(h.posted.map((p) => p.body.events.length), [200, 200, 50]);
  assert.equal(new Set(h.posted.flatMap((p) => p.body.events.map((e) => e.message_id))).size, 450);
  http.close();
  h.done();
});

test("what the phone said waits for an API that is away, and is given up only after the last wait", async () => {
  // Away for the first three requests (refused, then 502, then refused), back for the fourth.
  const h = harness({ api: (n) => (n === 2 ? 502 : n < 4 ? 0 : 200), eventRetryDelays: [5, 5, 5] });
  const sock = await linked(h);
  sock.ev.emit("messages.upsert", { type: "notify", messages: [{ key: { fromMe: false, remoteJid: "923005550001@s.whatsapp.net" }, message: { conversation: "STOP" } }] });
  await until(() => h.posted.length === 4);
  await tick(30);
  assert.equal(h.posted.length, 4, "taken on the fourth try, and not sent again");
  assert.deepEqual(h.posted.map((p) => p.body.events), Array(4).fill([{ type: "stop", from: "923005550001" }]));
  h.done();

  const gone = harness({ api: () => 0, eventRetryDelays: [5, 5] });
  const other = await linked(gone);
  other.ev.emit("messages.upsert", { type: "notify", messages: [{ key: { fromMe: false, remoteJid: "923005550001@s.whatsapp.net" }, message: { conversation: "STOP" } }] });
  await tick(80);
  assert.equal(gone.posted.length, 3, "the first try and one for each wait, then no more");
  gone.done();
});

test("the ids of sent messages outlive a restart, so a message read after a deploy is still reported", async () => {
  const h = harness();
  const http = await serve(h);
  const sock = await linked(h);
  fs.writeFileSync(path.join(h.root, "biz1", "creds.json"), JSON.stringify({ me: { id: ME } })); // what a scan saves
  await http.call("POST", "/sessions/biz1/send", { to: "923001234567", text: "Hi" });
  await until(() => fs.existsSync(path.join(h.root, "biz1", "easalpha-sent.json")));
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(h.root, "biz1", "easalpha-sent.json"), "utf8")), ["MSG1"]);
  http.close();
  sock.ev.removeAllListeners();

  // The gateway starts again on the same folder (a deploy).
  const next = harness({ root: h.root });
  next.gw.resume();
  await until(() => next.socks.length === 1);
  const resumed = next.last();
  resumed.user = { id: ME };
  resumed.ev.emit("connection.update", { connection: "open" });
  await tick();
  resumed.ev.emit("messages.update", [{ key: { id: "MSG1", fromMe: true }, update: { status: 4, messageTimestamp: 1798400060 } }, { key: { id: "UNKNOWN", fromMe: true }, update: { status: 4 } }]);
  await tick(40);
  assert.deepEqual(next.posted.flatMap((p) => p.body.events), [{ type: "status", message_id: "MSG1", status: "read", at: 1798400060 }]);

  // Disconnect forgets them with the link.
  await next.gw.logout("biz1");
  assert.equal(fs.existsSync(path.join(h.root, "biz1")), false);
  assert.equal(next.gw.sessions.get("biz1").sent.size, 0);
  next.done();
});

test("the WhatsApp version: a failed lookup does not replace a good version, and is asked again sooner", async () => {
  let clock = 0;
  const answers = [];
  let asked = 0;
  const ask = async () => { asked += 1; return answers.shift(); };
  const version = versionSource(ask, { now: () => clock, keep: 6 * 3600 * 1000, retry: 600 * 1000 });

  // Several sessions start together at boot: one question.
  answers.push({ version: [2, 3000, 2000], isLatest: true });
  assert.deepEqual(await Promise.all([version(), version(), version()]), Array(3).fill([2, 3000, 2000]));
  assert.equal(asked, 1);
  clock += 3600 * 1000;
  assert.deepEqual(await version(), [2, 3000, 2000]);
  assert.equal(asked, 1, "not asked again within six hours");

  // Six hours on the lookup fails: the library answers with the old version built into it. The good one stays.
  clock += 6 * 3600 * 1000;
  answers.push({ version: [2, 3000, 1000], isLatest: false, error: new Error("429") });
  assert.deepEqual(await version(), [2, 3000, 2000]);
  assert.equal(asked, 2);
  clock += 599 * 1000;
  await version();
  assert.equal(asked, 2, "not asked again for ten minutes");
  clock += 2 * 1000;
  answers.push({ version: [2, 3000, 3000], isLatest: true });
  assert.deepEqual(await version(), [2, 3000, 3000]);
  assert.equal(asked, 3);

  // With nothing good known yet, the built-in version is used, and the question is asked again after ten minutes.
  const fresh = versionSource(async () => ({ version: [2, 3000, 1000], isLatest: false }), { now: () => clock });
  assert.deepEqual(await fresh(), [2, 3000, 1000]);
  const broken = versionSource(async () => { throw new Error("no network"); }, { now: () => clock });
  assert.equal(await broken(), undefined);
});

test("with no token set the gateway answers nobody", async () => {
  const h = harness({ token: "" });
  const http = await serve(h);
  for (const token of ["", "anything"]) {
    const res = await http.call("GET", "/health", null, token);
    assert.equal(res.status, 401);
    assert.match((await res.json()).last_error, /WHATSAPP_GATEWAY_TOKEN is not set/);
  }
  http.close();
  h.done();
});
