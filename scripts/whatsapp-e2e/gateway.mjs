// The real gateway code (easalpha-whatsapp/gateway.js) with a stand-in for WhatsApp, for scripts/whatsapp-e2e.sh.
// Every route, the token, the reconnect and what the gateway reports back to the API are the real ones; only the
// connection to WhatsApp is pretend, so no message can leave this machine. Each "send" is written to a file, is
// "delivered" 0.7 s later and "read" 1.5 s later. A second server, on the control port, lets the check drop the
// connection (POST /drop/<session>) or have a number answer STOP (POST /stop/<session>/<digits>).
// Usage: PORT=3978 CONTROL_PORT=3979 WHATSAPP_GATEWAY_TOKEN=... EASALPHA_API_URL=... node gateway.mjs <sessions folder> <sent file>
import { EventEmitter } from "node:events";
import fs from "node:fs";
import http from "node:http";
import { createGateway } from "../../easalpha-whatsapp/gateway.js";

const [root, sentFile] = process.argv.slice(2);
const PORT = Number(process.env.PORT || 3978);
const CONTROL = Number(process.env.CONTROL_PORT || 3979);
const line = (level) => (o, msg) => console.log(JSON.stringify({ level, ...(typeof o === "object" ? o : {}), msg: msg ?? (typeof o === "string" ? o : undefined) }));
const log = { info: line("info"), warn: line("warn"), error: line("error"), debug() {}, child() { return log; } };
const socks = new Map(); // session id -> the latest pretend socket
let n = 0;

const connect = async ({ id, dir }) => {
  fs.mkdirSync(dir, { recursive: true });
  const sock = {
    id, ev: new EventEmitter(), user: { id: "99900000000:1@s.whatsapp.net" },
    end() {}, async logout() {},
    async sendMessage(jid, content) {
      const key = { id: `E2E${++n}`, remoteJid: jid, fromMe: true };
      fs.appendFileSync(sentFile, JSON.stringify({ session: id, to: jid, id: key.id, text: content.text ?? content.caption ?? null,
                                                  document: content.document ? { file: content.fileName, bytes: content.document.length } : null }) + "\n");
      setTimeout(() => sock.ev.emit("messages.update", [{ key, update: { status: 3 } }]), 700);
      setTimeout(() => sock.ev.emit("messages.update", [{ key, update: { status: 4 } }]), 1500);
      return { key };
    },
    signalRepository: { lidMapping: { getPNForLID: async () => null } },
  };
  socks.set(id, sock);
  setTimeout(() => sock.ev.emit("connection.update", { connection: "open" }), 50); // a phone that was scanned
  return sock;
};

const gw = createGateway({ root, token: process.env.WHATSAPP_GATEWAY_TOKEN, apiUrl: process.env.EASALPHA_API_URL, log, connect,
                           retryDelays: [Number(process.env.RECONNECT_MS || 8000)] });
gw.app.listen(PORT, () => console.log(`stand-in gateway on ${PORT}`));

http.createServer((req, res) => {
  const [, action, id, arg] = req.url.split("/");
  const sock = socks.get(id);
  if (!sock) { res.writeHead(404); return res.end("no such session"); }
  // 428: WhatsApp closed the connection. The gateway opens it again after RECONNECT_MS.
  if (action === "drop") sock.ev.emit("connection.update", { connection: "close", lastDisconnect: { error: Object.assign(new Error("Connection Closed"), { output: { statusCode: 428 } }) } });
  if (action === "stop") sock.ev.emit("messages.upsert", { type: "notify", messages: [{ key: { remoteJid: `${arg}@s.whatsapp.net`, fromMe: false, id: `IN${++n}` }, message: { conversation: "Stop" } }] });
  res.writeHead(200); res.end("ok");
}).listen(CONTROL, "127.0.0.1", () => console.log(`control on ${CONTROL}`));
