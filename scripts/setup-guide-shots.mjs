// Screenshots for the client setup guide (easalpha.com/setup-guide), plus the visible buttons and tabs of each screen.
// Usage: node scripts/setup-guide-shots.mjs [out dir]   (WEB_URL, API_URL, EMAIL, PASSWORD from the environment)
import { chromium } from "playwright";
import fs from "node:fs";
const WEB = process.env.WEB_URL || "http://localhost:3000", API = process.env.API_URL || "http://localhost:3001/api/v1", OUT = process.argv[2] || "tmp/setup-guide/raw";
const EMAIL = process.env.EMAIL || "demo@easalpha.com", PASSWORD = process.env.PASSWORD || "password123";
fs.mkdirSync(OUT, { recursive: true });
const PAGES = (process.env.ONLY ? process.env.ONLY.split(",") : null);
const LIST = [
  ["checklist", "/admin/settings/checklist"], ["store", "/admin/settings/store"], ["branding", "/admin/settings/branding"], ["hours", "/admin/settings/business-hours"],
  ["modules", "/admin/settings/modules"], ["categories", "/admin/products/categories"], ["catalog", "/admin/products/catalog"], ["modifiers", "/admin/products/modifier-groups"],
  ["deals", "/admin/products/deals"], ["tax-rates", "/admin/products/tax-rates"], ["charges-tax", "/admin/settings/charges-tax"], ["payment-methods", "/admin/settings/payment-methods"],
  ["admin-staff", "/admin/staff/admin-staff"], ["cashiers", "/admin/staff/cashiers"], ["order-takers", "/admin/staff/order-takers"], ["roles", "/admin/staff/roles"],
  ["tables", "/admin/tables"], ["stations", "/admin/products/stations"], ["devices", "/admin/settings/devices"], ["pos-settings", "/admin/settings/point-of-sale"],
  ["discounts", "/admin/settings/regular-discounts"], ["vouchers", "/admin/settings/vouchers"], ["loyalty", "/admin/settings/loyalty-points"], ["security-cash", "/admin/settings/security-cash"],
  ["customers", "/admin/customers"], ["customer-bills", "/admin/customers/bills"], ["customer-payments", "/admin/customers/payments"],
  ["inv-items", "/admin/inventory/items"], ["inv-units", "/admin/inventory/units"], ["inv-recipes", "/admin/inventory/recipes"], ["inv-actions", "/admin/inventory/stock-actions"], ["inv-settings", "/admin/inventory/settings"],
  ["whatsapp", "/admin/settings/whatsapp"], ["website", "/admin/settings/website"], ["qr", "/admin/settings/qr"],
  ["day-close", "/admin/finance/day-close"], ["shifts", "/admin/finance/shifts"], ["reports", "/admin/reports"], ["plan", "/admin/settings/plan"],
  ["canteen-settings", "/admin/canteen/settings"], ["payroll-employees", "/admin/payroll/employees"], ["riders", "/admin/riders/manage"], ["download", "/download"],
];
const browser = await chromium.launch({ channel: "chrome", headless: true });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const p = await ctx.newPage();
await p.goto(WEB + "/login"); await p.waitForSelector("input", { timeout: 120000 });
await p.locator('input[type="email"], input[name="email"]').first().fill(EMAIL);
await p.locator('input[type="password"]').first().fill(PASSWORD);
await p.getByRole("button", { name: /Sign in|Log in|Login/i }).first().click();
await p.waitForURL(/\/admin/, { timeout: 240000, waitUntil: "commit" }); await p.waitForTimeout(4000);
const labels = {};
for (const [key, path] of LIST) {
  if (PAGES && !PAGES.includes(key)) continue;
  try {
    await p.goto(WEB + path, { timeout: 180000, waitUntil: "domcontentloaded" }); await p.waitForTimeout(3500);
    await p.screenshot({ path: `${OUT}/${key}.png` });
    labels[key] = await p.evaluate(() => {
      const main = document.querySelector("main") || document.body;
      const t = (sel) => [...main.querySelectorAll(sel)].map((e) => (e.innerText || e.getAttribute("aria-label") || "").trim().replace(/\s+/g, " ")).filter(Boolean);
      return { h: t("h1,h2,h3").slice(0, 25), buttons: [...new Set(t("button,a[role=button]"))].slice(0, 40), tabs: t("[role=tab]"), labels: [...new Set(t("label"))].slice(0, 60) };
    });
    console.log("ok", key);
  } catch (e) { console.log("fail", key, e.message.split("\n")[0]); }
}
if (Object.keys(labels).length) fs.writeFileSync(`${OUT}/labels.json`, JSON.stringify(labels, null, 1));
// The till: pair a device and sign in with the cashier PIN, as a client does on day one.
if (!process.env.SKIP_POS && (!PAGES || PAGES.includes("pos"))) {
  const login = await (await fetch(API + "/auth/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email: EMAIL, password: PASSWORD }) })).json();
  const H = { "Content-Type": "application/json", Authorization: `Bearer ${login.access_token}` };
  const old = (await (await fetch(API + "/devices", { headers: H })).json()).data || [];
  for (const d of old) if (d.name === "Guide till") await fetch(`${API}/devices/${d.id}`, { method: "DELETE", headers: H });
  const till = await (await fetch(API + "/devices", { method: "POST", headers: H, body: JSON.stringify({ name: "Guide till", kind: "till" }) })).json();
  const t = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
  await t.goto(WEB + "/pos/pair"); await t.waitForSelector("button", { timeout: 120000 }); await t.waitForTimeout(1500);
  await t.screenshot({ path: `${OUT}/pos-pair.png` });
  for (const d of till.pairing_code) { await t.getByRole("button", { name: d, exact: true }).first().click(); await t.waitForTimeout(200); }
  await t.getByRole("button", { name: "Pair" }).click();
  await t.waitForURL(/\/pos\/pin/, { timeout: 60000 }); await t.waitForTimeout(1500);
  await t.screenshot({ path: `${OUT}/pos-pin.png` });
  for (const d of "1111") { await t.getByRole("button", { name: d, exact: true }).first().click(); await t.waitForTimeout(300); }
  await t.waitForTimeout(6000);
  const body = await t.locator("body").innerText();
  if (/Open shift|Opening cash|Start shift/i.test(body)) { await t.screenshot({ path: `${OUT}/pos-open-shift.png` }); }
  console.log("pos url", t.url());
  await t.screenshot({ path: `${OUT}/pos.png` });
  fs.writeFileSync(`${OUT}/pos-text.txt`, body.slice(0, 3000));
}
await browser.close();
