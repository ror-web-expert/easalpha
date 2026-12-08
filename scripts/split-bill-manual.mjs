// Manual walk-through of a split bill on the real till (local stack): three people, one bill, two shares on khata,
// then the ledger, the receipt, a refund of one share and the balance rebuild are checked through the API.
// Usage: node scripts/split-bill-manual.mjs <out dir>   (API on 3001, web on 3000, demo@easalpha.com)
import { chromium } from "playwright";
import fs from "node:fs";
const API = process.env.API_URL || "http://localhost:3001/api/v1", WEB = process.env.WEB_URL || "http://localhost:3000", OUT = process.argv[2] || "/tmp/split-shots";
const EMAIL = process.env.EMAIL || "demo@easalpha.com", PASSWORD = process.env.PASSWORD || "password123"; // production Demo Cafe: EMAIL/PASSWORD env
fs.mkdirSync(OUT, { recursive: true });
const log = (...a) => console.log(...a);
const call = async (path, { method = "GET", token, body } = {}) => {
  const r = await fetch(API + path, { method, headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
  let j = null; try { j = await r.json(); } catch {} return { status: r.status, j };
};
const T = (await call("/auth/login", { method: "POST", body: { email: EMAIL, password: PASSWORD } })).j.access_token;
const money = (m) => `Rs ${(m / 100).toLocaleString("en-PK")}`;

// Three people with accounts. Usman's limit is small, to see the limit refused.
const people = {};
for (const [name, phone, limit] of [["Split Test Bilal", "+923005550002", 1_000_000], ["Split Test Hamza", "+923005550003", 1_000_000], ["Split Test Usman", "+923005550004", 20_000]]) {
  const found = (await call(`/customers/search?q=${encodeURIComponent(name)}&limit=5`, { token: T })).j?.data?.find((c) => c.name === name);
  people[name] = found || (await call("/customers", { method: "POST", token: T, body: { name, phone, credit_limit_minor: limit, source: "in_store" } })).j;
  if (!people[name]?.id) { console.error("customer failed", name, people[name]); process.exit(1); }
}
const before = Object.fromEntries(Object.entries(people).map(([n, c]) => [n, c.balance_minor]));
log("balances before", before);

const old = (await call("/devices", { token: T })).j?.data || [];
for (const d of old) if (d.name === "Split test till") await call(`/devices/${d.id}`, { method: "DELETE", token: T });
const till = await call("/devices", { method: "POST", token: T, body: { name: "Split test till", kind: "till" } });
if (till.status !== 201) { console.error("till", till); process.exit(1); }

const browser = await chromium.launch({ channel: "chrome", headless: true });
const ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 } });
const p = await ctx.newPage();
const shot = (n) => p.screenshot({ path: `${OUT}/${n}.png` });
await p.goto(WEB + "/pos/pair"); await p.waitForSelector("button", { timeout: 120000 });
for (const d of till.j.pairing_code) await p.getByRole("button", { name: d, exact: true }).first().click();
await p.getByRole("button", { name: "Pair" }).click();
await p.waitForURL(/\/pos\/pin/, { timeout: 60000 }); await p.waitForSelector("button");
for (const d of (process.env.PIN || "1111")) await p.getByRole("button", { name: d, exact: true }).first().click();
await p.waitForURL(/\/pos$/, { timeout: 60000 }); await p.waitForTimeout(3000);
const closeDialogs = async () => { for (let i = 0; i < 4 && (await p.locator('[role="dialog"]').count()); i++) { await p.keyboard.press("Escape"); await p.waitForTimeout(400); } };
await closeDialogs();
await p.getByRole("button", { name: /Dine-in/ }).first().click().catch(() => {});
await p.getByRole("button", { name: /^Quick add/ }).first().click(); await p.waitForTimeout(300);
await p.getByRole("button", { name: /^Quick add/ }).first().click(); await p.waitForTimeout(300);
await p.getByRole("button", { name: /^Quick add/ }).nth(1).click(); await p.waitForTimeout(500);
await p.keyboard.press("F8"); await p.waitForTimeout(2500);
// The waiter feature (0b3dcf8) asks who took the order before payment on the dev demo: pick the first waiter, then F8 again.
const waiterDlg = p.locator('[role="dialog"]', { hasText: "Who took this order?" });
if (await waiterDlg.count()) { await waiterDlg.getByRole("button", { name: /Usman Tariq/ }).first().click(); await p.waitForTimeout(800); if (!(await p.locator('[role="dialog"]', { hasText: "Payment (F8)" }).count())) { await p.keyboard.press("F8"); await p.waitForTimeout(2000); } }
await shot("0-waiter-or-payment");
const dlg = p.locator('[role="dialog"]', { hasText: "Payment (F8)" }).last();
const dueText = await dlg.locator("div.text-4xl").first().textContent();
log("payment screen total due", dueText);
await shot("1-payment-screen");
await dlg.getByRole("button", { name: /Split the bill/ }).click(); await p.waitForTimeout(500);
await shot("2-split-open");
const pickPerson = async (name) => {
  const box = dlg.getByLabel("Search customers");
  await box.fill(""); await box.fill(name); await p.waitForTimeout(900);
  await dlg.getByRole("option", { name: new RegExp(name) }).first().click(); await p.waitForTimeout(400);
};
// No customer on the order: person 1 and 2 are picked; then a third seat.
await pickPerson("Split Test Bilal");
await pickPerson("Split Test Hamza");
await dlg.getByRole("button", { name: /Add a person/ }).click(); await p.waitForTimeout(300);
await pickPerson("Split Test Usman");
await shot("3-three-people-equal");
// Bilal pays cash; Hamza and Usman on khata (the default for added people). Usman's limit is Rs 200: expect the server to refuse.
const row = (name) => dlg.locator("li", { has: p.getByText(name, { exact: true }) }).first();
await row("Split Test Bilal").getByRole("button", { name: "Cash", exact: true }).click();
const parts = {};
for (const n of Object.keys(people)) parts[n] = await dlg.getByLabel(`Part for ${n}`).inputValue();
log("parts shown", parts);
await shot("4-methods-picked");
await dlg.getByRole("button", { name: /Take 3 parts/ }).click(); await p.waitForTimeout(500);
await shot("5-parts-taken");
await dlg.getByRole("button", { name: "Finish" }).click(); await p.waitForTimeout(2500);
await shot("6-after-finish-over-limit");
const toastText = await p.locator("body").innerText();
log("over-limit refused on screen:", /limit/i.test(toastText) ? "yes" : "NO (check screenshot)");
// Usman pays cash instead: remove his khata part, take it in cash.
const usmanRow = p.locator('[role="dialog"]').last().locator("li", { hasText: "Split Test Usman" }).first();
await usmanRow.getByRole("button", { name: "Remove" }).click().catch(() => {});
await p.waitForTimeout(400);
await p.locator('[role="dialog"]').last().getByRole("button", { name: "Cash", exact: true }).first().click();
await p.waitForTimeout(400);
await shot("7-usman-cash-draft");
await p.locator('[role="dialog"]').last().getByRole("button", { name: /^Pay Rs/ }).click(); await p.waitForTimeout(3000);
await shot("8-receipt");
const receiptText = await p.locator("body").innerText();
log("receipt shows ON ACCOUNT block:", /ON ACCOUNT/.test(receiptText) ? "yes" : "no");
log("receipt names Hamza:", /Split Test Hamza/.test(receiptText) ? "yes" : "no");

// Server side: the order, each ledger, the receipt and a refund of Hamza's share.
const hamza = people["Split Test Hamza"], bilal = people["Split Test Bilal"], usman = people["Split Test Usman"];
const orders = (await call(`/orders?customer_id=${hamza.id}&from=2000-01-01&to=2100-01-01`, { token: T })).j?.data || [];
const order = orders.sort((a, b) => (a.created_at < b.created_at ? 1 : -1))[0];
log("order found by Hamza (a sharer):", order ? `${order.label} ${order.status} ${order.payment_status} total ${money(order.total_minor)}` : "NONE");
const receipt = (await call(`/orders/${order.id}/receipt`, { token: T })).j;
log("server receipt payments:", receipt.payments.map((x) => `${x.method} ${money(x.amount_minor)} ${x.payer?.name ?? "-"}`).join(" | "));
log("server receipt khata accounts:", JSON.stringify(receipt.khata?.accounts?.map((a) => ({ name: a.name, share: money(a.amount_minor), balance: money(a.balance_minor) }))));
for (const c of [bilal, hamza, usman]) {
  const l = (await call(`/customers/${c.id}/ledger`, { token: T })).j;
  const fresh = (await call(`/customers/${c.id}`, { token: T })).j;
  log(`ledger ${c.name}: balance ${money(fresh.balance_minor)} (was ${money(before[c.name])}); entries for this order:`, JSON.stringify((l.entries || []).filter((e) => e.order_id === order.id).map((e) => ({ kind: e.kind, amount: money(e.amount_minor), payers: e.payers, order_total: money(e.order_total_minor ?? 0), balance: money(e.balance_minor) }))));
}
const share = receipt.payments.find((x) => x.payer?.name === hamza.name)?.amount_minor;
const bad = await call(`/orders/${order.id}/refunds`, { method: "POST", token: T, body: { amount_minor: share + 100, method_code: "khata", reason: "manual test: too much", customer_id: hamza.id } });
log("refund more than Hamza's share:", bad.status, bad.j?.error?.code, bad.j?.error?.message);
const wrong = await call(`/orders/${order.id}/refunds`, { method: "POST", token: T, body: { amount_minor: 100, method_code: "khata", reason: "manual test: wrong person", customer_id: usman.id } });
log("refund to Usman (paid cash):", wrong.status, wrong.j?.error?.code, wrong.j?.error?.message);
const ok = await call(`/orders/${order.id}/refunds`, { method: "POST", token: T, body: { amount_minor: 5_000, method_code: "khata", reason: "manual test: cold chai", customer_id: hamza.id } });
log("refund Rs 50 of Hamza's share:", ok.status, ok.j?.refund ? `refund ${money(ok.j.refund.amount_minor)} to ${ok.j.refund.customer_id === hamza.id ? "Hamza" : "??"}` : JSON.stringify(ok.j));
const after = (await call(`/customers/${hamza.id}/ledger`, { token: T })).j;
log("Hamza ledger tail:", JSON.stringify(after.entries.slice(-2).map((e) => ({ kind: e.kind, amount: money(e.amount_minor), balance: money(e.balance_minor) }))));
log("Bilal balance unchanged:", money((await call(`/customers/${bilal.id}`, { token: T })).j.balance_minor), "was", money(before[bilal.name]));
// The order from the admin side: the receipt's refunds carry the account.
const r2 = (await call(`/orders/${order.id}/receipt`, { token: T })).j;
log("receipt refunds:", JSON.stringify(r2.refunds));
await browser.close();
fs.writeFileSync(`${OUT}/order.json`, JSON.stringify({ order_id: order.id, hamza: hamza.id, bilal: bilal.id, usman: usman.id }));
log("done");
