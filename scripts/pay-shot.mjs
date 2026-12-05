// Screenshots of the till's payment screen with the Payment Screen switches on, then off. Local stack only.
// Usage: node scripts/pay-shot.mjs <out dir>
import { chromium } from "playwright";
const API = "http://localhost:3001/api/v1", WEB = "http://localhost:3000", OUT = process.argv[2];
const call = async (path, { method = "GET", token, body } = {}) => {
  const r = await fetch(API + path, { method, headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
  let j = null; try { j = await r.json(); } catch {} return { status: r.status, j };
};
const T = (await call("/auth/login", { method: "POST", body: { email: "demo@easalpha.com", password: "password123" } })).j.access_token;
const set = (values) => call("/settings", { method: "PATCH", token: T, body: { values } });
console.log("settings", (await set({ "charges.service_charge.value": 5, "charges.service_charge.order_types": ["dine_in"], "pos.payment.discounts": true, "pos.payment.tip": true, "pos.payment.service_charge_editable": true })).status);
const lo = await call("/loyalty/settings", { method: "PATCH", token: T, body: { loyalty_enabled: true } });
console.log("loyalty", lo.status);
const old = (await call("/devices", { token: T })).j?.data || [];
for (const d of old) if (d.name === "Pay shot till") await call(`/devices/${d.id}`, { method: "DELETE", token: T });
const till = await call("/devices", { method: "POST", token: T, body: { name: "Pay shot till", kind: "till" } });

const browser = await chromium.launch({ channel: "chrome", headless: true });
const p = await (await browser.newContext({ viewport: { width: 1854, height: 1000 } })).newPage();
await p.goto(WEB + "/pos/pair"); await p.waitForSelector("button", { timeout: 120000 });
for (const d of till.j.pairing_code) await p.getByRole("button", { name: d, exact: true }).first().click();
await p.getByRole("button", { name: "Pair" }).click();
await p.waitForURL(/\/pos\/pin/, { timeout: 60000 }); await p.waitForSelector("button");
for (const d of (process.env.PIN || "1111")) await p.getByRole("button", { name: d, exact: true }).first().click();
await p.waitForURL(/\/pos$/, { timeout: 60000 }); await p.waitForTimeout(3000);
const closeDialogs = async () => { for (let i = 0; i < 4 && (await p.locator('[role="dialog"]').count()); i++) { await p.keyboard.press("Escape"); await p.waitForTimeout(400); } };
const openPay = async (name) => {
  await closeDialogs();
  // Dine-in, then the first item in the grid.
  await p.getByRole("button", { name: /Dine-in/ }).first().click().catch(() => {});
  await p.getByRole("button", { name: /^Quick add/ }).first().click();
  await p.waitForTimeout(500);
  await p.keyboard.press("F8"); await p.waitForTimeout(1500);
  await p.screenshot({ path: `${OUT}/${name}.png` });
};
await openPay("1-closed");
const disc = p.locator('[role="dialog"]').getByRole("button", { name: /^Discount/ });
if (await disc.count()) { await disc.click(); await p.waitForTimeout(500); await p.screenshot({ path: `${OUT}/2-discount-open.png` }); }
await closeDialogs();
await set({ "pos.payment.discounts": false, "pos.payment.tip": false, "charges.service_charge.value": 0 });
await call("/loyalty/settings", { method: "PATCH", token: T, body: { loyalty_enabled: false } });
await p.reload(); await p.waitForTimeout(4000);
await openPay("3-all-off");
await set({ "pos.payment.discounts": true, "pos.payment.tip": true, "pos.payment.service_charge_editable": true });
await browser.close();
