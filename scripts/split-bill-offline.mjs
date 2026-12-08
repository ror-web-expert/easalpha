// Offline split bill on the real till: the till loses the internet, a bill is split between two saved customers on
// khata, the receipt prints from the till's own copy, and once the internet is back the queue puts each share on the
// right account on the server. Usage: node scripts/split-bill-offline.mjs <out dir>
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
const find = async (name) => (await call(`/customers/search?q=${encodeURIComponent(name)}&limit=5`, { token: T })).j?.data?.find((c) => c.name === name);
const bilal = await find("Split Test Bilal"), hamza = await find("Split Test Hamza");
const before = { bilal: bilal.balance_minor, hamza: hamza.balance_minor };
log("balances before", { bilal: money(before.bilal), hamza: money(before.hamza) });
for (const d of (await call("/devices", { token: T })).j?.data || []) if (d.name === "Split offline till") await call(`/devices/${d.id}`, { method: "DELETE", token: T });
const till = await call("/devices", { method: "POST", token: T, body: { name: "Split offline till", kind: "till" } });
const browser = await chromium.launch({ channel: "chrome", headless: true });
const ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 } });
const p = await ctx.newPage();
const shot = (n) => p.screenshot({ path: `${OUT}/${n}.png` });
await p.goto(WEB + "/pos/pair"); await p.waitForSelector("button", { timeout: 120000 });
for (const d of till.j.pairing_code) await p.getByRole("button", { name: d, exact: true }).first().click();
await p.getByRole("button", { name: "Pair" }).click();
await p.waitForURL(/\/pos\/pin/, { timeout: 60000 }); await p.waitForSelector("button");
for (const d of (process.env.PIN || "1111")) await p.getByRole("button", { name: d, exact: true }).first().click();
await p.waitForURL(/\/pos$/, { timeout: 60000 }); await p.waitForTimeout(6000); // the customer list syncs to the till
const closeDialogs = async () => { for (let i = 0; i < 4 && (await p.locator('[role="dialog"]').count()); i++) { await p.keyboard.press("Escape"); await p.waitForTimeout(400); } };
await closeDialogs();
await ctx.setOffline(true);
await p.waitForTimeout(2500);
await p.getByRole("button", { name: /Dine-in/ }).first().click().catch(() => {});
await p.getByRole("button", { name: /^Quick add/ }).first().click(); await p.waitForTimeout(400);
await p.keyboard.press("F8"); await p.waitForTimeout(2500);
// The waiter feature (another change in this tree) may ask who took the order first: pick the first waiter, then F8 again.
const waiterDlg = p.locator('[role="dialog"]', { hasText: "Who took this order?" });
if (await waiterDlg.count()) { await waiterDlg.getByRole("button", { name: /Usman Tariq/ }).first().click(); await p.waitForTimeout(800); if (!(await p.locator('[role="dialog"]', { hasText: "Payment (F8)" }).count())) { await p.keyboard.press("F8"); await p.waitForTimeout(2000); } }
await shot("off-0-after-f8");
log("dialogs open:", await p.locator('[role="dialog"]').count(), JSON.stringify((await p.locator('[role="dialog"]').allInnerTexts()).map((t) => t.slice(0, 160))));
const dlg = p.locator('[role="dialog"]', { hasText: "Payment (F8)" }).last();
log("till says:", (await p.locator("header, nav").first().innerText().catch(() => "")).includes("Offline") ? "Offline" : "(status not read)");
await dlg.getByRole("button", { name: /Split the bill/ }).click(); await p.waitForTimeout(500);
const pickPerson = async (name) => {
  const box = dlg.getByLabel("Search customers");
  await box.fill(""); await box.fill(name); await p.waitForTimeout(700);
  const opt = dlg.getByRole("option", { name: new RegExp(name) }).first();
  if (!(await opt.count())) { await shot("off-no-result"); throw new Error(`no offline result for ${name}`); }
  await opt.click(); await p.waitForTimeout(300);
};
await pickPerson("Split Test Bilal");
await pickPerson("Split Test Hamza");
await shot("off-1-split");
const parts = { bilal: await dlg.getByLabel("Part for Split Test Bilal").inputValue(), hamza: await dlg.getByLabel("Part for Split Test Hamza").inputValue() };
log("offline parts (both on khata):", parts);
await dlg.getByRole("button", { name: /Take 2 parts/ }).click(); await p.waitForTimeout(400);
await dlg.getByRole("button", { name: "Finish" }).click(); await p.waitForTimeout(3000);
await shot("off-2-receipt");
const text = await p.locator("body").innerText();
log("offline receipt names both:", /Split Test Bilal/.test(text) && /Split Test Hamza/.test(text) ? "yes" : "no");
log("offline receipt ON ACCOUNT block:", /ON ACCOUNT/.test(text) ? "yes" : "no");
await closeDialogs();
await ctx.setOffline(false);
await p.waitForTimeout(12000); // the queue pushes once the internet is back
await shot("off-3-back-online");
const b2 = (await call(`/customers/${bilal.id}`, { token: T })).j, h2 = (await call(`/customers/${hamza.id}`, { token: T })).j;
log("server balances after sync:", { bilal: `${money(b2.balance_minor)} (was ${money(before.bilal)})`, hamza: `${money(h2.balance_minor)} (was ${money(before.hamza)})` });
const orders = (await call(`/orders?customer_id=${bilal.id}&from=2000-01-01&to=2100-01-01`, { token: T })).j?.data || [];
const order = orders.sort((a, b) => (a.created_at < b.created_at ? 1 : -1))[0];
if (order) {
  const r = (await call(`/orders/${order.id}/receipt`, { token: T })).j;
  log("synced order:", order.label, order.status, order.payment_status, "payments:", r.payments.map((x) => `${x.method} ${money(x.amount_minor)} ${x.payer?.name ?? "-"}`).join(" | "));
  const lh = (await call(`/customers/${hamza.id}/ledger`, { token: T })).j.entries.filter((e) => e.order_id === order.id);
  log("Hamza ledger for it:", JSON.stringify(lh.map((e) => ({ kind: e.kind, amount: money(e.amount_minor), payers: e.payers }))));
} else log("NO synced order found for Bilal");
await browser.close();
log("done");
