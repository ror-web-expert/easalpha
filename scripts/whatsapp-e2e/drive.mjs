// The checks of scripts/whatsapp-e2e.sh: the Demo Cafe owner and the super admin use the API as the screens do, and
// each message is followed through the real job queue to the stand-in gateway and back. Prints PASS or FAIL for
// each check; the exit code is 0 only when every check passed.
// The numbers begin with +999, a country code nobody has, so no message here could reach a person even by mistake.
import fs from "node:fs";

const API = process.env.API || "http://localhost:3011/api/v1";
const CONTROL = process.env.CONTROL || "http://127.0.0.1:3979";
const SENT = process.env.SENT;
const run = String(Date.now()).slice(-7);
const CUSTOMER = `+9990${run}1`;
const CODE_BEFORE = `+9990${run}2`;
const CODE_AFTER = `+9990${run}3`;
const results = [];

async function call(method, path, body, token, base = API) {
  const res = await fetch(base + path, { method, headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const raw = await res.text();
  let data = {};
  try { data = JSON.parse(raw); } catch { /* an empty or plain answer */ }
  return { status: res.status, data };
}
const check = (name, ok, detail = "") => { results.push(!!ok); console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? `   [${detail}]` : ""}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const sent = () => (fs.existsSync(SENT) ? fs.readFileSync(SENT, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l)) : []);
const sentTo = (phone) => sent().filter((l) => l.to.startsWith(phone.slice(1)));
async function until(fn, seconds, every = 500) {
  const end = Date.now() + seconds * 1000;
  let last;
  while (Date.now() < end) {
    last = await fn();
    if (last) return last;
    await sleep(every);
  }
  return last;
}

// ---- sign in ----
const login = (await call("POST", "/auth/login", { email: "demo@easalpha.com", password: "password123" })).data;
const token = login.access_token;
const biz = login.business?.id;
check("the owner signs in to the Demo Cafe", token && biz);
if (!token) process.exit(1);
const health = (await call("GET", "/health")).data;
check("row security binds the API's database role, as on the live server", health.rls === true, `rls ${health.rls}`);

const connection = async () => (await call("GET", "/whatsapp/connection", null, token)).data;
const message = async (id) => ((await call("GET", "/whatsapp/messages?limit=50", null, token)).data.data || []).find((m) => m.id === id);
const statusIn = (id, ...wanted) => async () => { const m = await message(id); return m && wanted.includes(m.status) ? m : null; };

// ---- 1. link the phone ----
let c = await connection();
check("before linking: not connected", c.status === "disconnected" && !c.linked, `status ${c.status}`);
await call("POST", "/whatsapp/connection/start", {}, token);
c = await until(async () => { const x = await connection(); return x.status === "connected" ? x : null; }, 15);
check("after Start pairing and a scan: connected, with the number", c?.linked === true && c?.phone === "+99900000000", `status ${c?.status}, phone ${c?.phone}`);

// ---- 2. one message through the real queue ----
const made = await call("POST", "/customers", { name: "E2E WhatsApp Test", phone: CUSTOMER }, token);
const customer = made.data.id;
check("a test customer is made", customer, `${made.status} ${JSON.stringify(made.data.error || "")}`);
if (!customer) process.exit(1);

const m1 = (await call("POST", "/whatsapp/send", { customer_id: customer, template: "account_statement" }, token)).data;
check("Manual Send answers that the message is on its way", m1.status === "queued", `status ${m1.status} ${JSON.stringify(m1.error || "")}`);
let got = await until(statusIn(m1.id, "sent", "delivered", "read"), 20);
check("the job worker, which has no business of its own, found the message and sent it", got, `status ${(await message(m1.id))?.status}, error ${(await message(m1.id))?.error}`);
const first = sentTo(CUSTOMER)[0];
check("it left through the business's own session, to the customer's number", first?.session === biz && first?.text, first?.text?.slice(0, 70));
got = await until(statusIn(m1.id, "read"), 15);
check("delivered, then read, as the gateway reported back", got?.delivered_at && got?.read_at, `status ${(await message(m1.id))?.status}`);

// ---- 3. the connection drops for a moment ----
await call("POST", `/drop/${biz}`, null, null, CONTROL);
await sleep(300);
c = await connection();
check("connection lost: shown as reconnecting, still linked", c.status === "connecting" && c.linked === true, `status ${c.status}, linked ${c.linked}`);
const m2 = (await call("POST", "/whatsapp/send", { customer_id: customer, template: "account_statement" }, token)).data;
check("a message made while reconnecting is accepted, not only stored", m2.status === "queued", `status ${m2.status}`);
got = await until(async () => { const m = await message(m2.id); return m?.status === "queued" && (m.error || "").startsWith("Waiting to send") ? m : null; }, 10, 300);
check("Send Logs says what it is waiting for", got, (await message(m2.id))?.error || "");
const t0 = Date.now();
got = await until(statusIn(m2.id, "sent", "delivered", "read"), 90, 1000);
check("it went out by itself once the phone was back", got, `after ${Math.round((Date.now() - t0) / 1000)} s, status ${(await message(m2.id))?.status}, error ${(await message(m2.id))?.error}`);
check("and once, not twice", sentTo(CUSTOMER).length === 2, `${sentTo(CUSTOMER).length} sends to the customer`);

// ---- 4. bulk send, then the customer answers STOP ----
let bulk = (await call("POST", "/whatsapp/bulk", { customer_ids: [customer], template: "account_statement" }, token)).data;
check("a bulk send reaches the customer", bulk.sent === 1 && bulk.skipped === 0 && (await until(async () => sentTo(CUSTOMER).length === 3, 20)), JSON.stringify(bulk));
await call("POST", `/stop/${biz}/${CUSTOMER.slice(1)}`, null, null, CONTROL);
await sleep(3000);
bulk = (await call("POST", "/whatsapp/bulk", { customer_ids: [customer], template: "account_statement" }, token)).data;
check("after STOP a bulk send skips that customer", bulk.sent === 0 && bulk.skipped === 1, JSON.stringify(bulk));

// ---- 5. login codes never use a business's phone ----
const before = sent().length;
const o1 = await call("POST", "/auth/otp/request", { phone: CODE_BEFORE, purpose: "signup" });
await sleep(4000);
check("a code asked while only a business's phone is linked does not go through that phone", o1.status === 200 && sent().length === before, `${o1.status}, sends ${before} -> ${sent().length}`);

const stoken = (await call("POST", "/super/login", { email: "admin@easalpha.com", password: "admin12345" })).data.access_token;
const own = async () => (await call("GET", "/super/whatsapp/connection", null, stoken)).data;
let s = await own();
check("the super panel shows EasAlpha's own phone as not linked: codes cannot be sent", s.codes_available === false && s.codes?.not_sent >= 1, JSON.stringify(s.codes));
check("a business login cannot open EasAlpha's own phone", (await call("GET", "/super/whatsapp/connection", null, token)).status === 401);
await call("POST", "/super/whatsapp/connection/start", {}, stoken);
s = await until(async () => { const x = await own(); return x.status === "connected" ? x : null; }, 15);
check("EasAlpha's own phone linked: codes can be sent", s?.codes_available === true, `status ${s?.status}`);
const o2 = (await call("POST", "/auth/otp/request", { phone: CODE_AFTER, purpose: "signup" })).data;
const codeLine = await until(async () => sentTo(CODE_AFTER)[0], 20);
check("the code went out through EasAlpha's own session, not the business's", codeLine?.session === "platform" && (codeLine?.text || "").includes(String(o2.dev_code)), `session ${codeLine?.session}`);
s = await own();
check("the super panel counts the codes", s.codes?.sent >= 1 && s.codes?.not_sent >= 1, JSON.stringify(s.codes));

// ---- 6. unlink both ----
await call("POST", "/whatsapp/connection/logout", {}, token);
await call("POST", "/super/whatsapp/connection/logout", {}, stoken);
await sleep(1000);
c = await connection();
s = await own();
check("Disconnect unlinks both phones", c.status === "disconnected" && !c.linked && s.status === "disconnected", `business ${c.status}, EasAlpha ${s.status}`);
const m3 = (await call("POST", "/whatsapp/send", { customer_id: customer, template: "account_statement" }, token)).data;
check("with no phone linked a Manual Send is only stored, and says so", m3.status === "logged", `status ${m3.status}`);

console.log(`\n${results.filter(Boolean).length} of ${results.length} checks passed`);
process.exit(results.every(Boolean) ? 0 : 1);
