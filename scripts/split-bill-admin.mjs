// Admin side of a split bill: the customer's ledger shows the share, the order's Payments tab shows who paid each part,
// and a khata refund asks whose account to credit. Usage: node scripts/split-bill-admin.mjs <out dir> <order.json from the till script>
import { chromium } from "playwright";
import fs from "node:fs";
const WEB = process.env.WEB_URL || "http://localhost:3000", OUT = process.argv[2] || "/tmp/split-shots";
const EMAIL = process.env.EMAIL || "demo@easalpha.com", PASSWORD = process.env.PASSWORD || "password123";
const ids = JSON.parse(fs.readFileSync(`${OUT}/order.json`, "utf8"));
const browser = await chromium.launch({ channel: "chrome", headless: true });
const p = await (await browser.newContext({ viewport: { width: 1600, height: 1000 } })).newPage();
await p.goto(WEB + "/login"); await p.waitForSelector("input", { timeout: 120000 });
await p.locator('input[type="email"], input[name="email"]').first().fill(EMAIL);
await p.locator('input[type="password"]').first().fill(PASSWORD);
await p.getByRole("button", { name: /Sign in|Log in|Login/i }).first().click();
await p.waitForURL(/\/admin/, { timeout: 240000 }).catch(async () => { await p.screenshot({ path: `${OUT}/adm-0-login-stuck.png` }); console.log("login did not reach /admin; url", p.url()); }); await p.waitForTimeout(2000);
await p.goto(`${WEB}/admin/customers/${ids.hamza}`); await p.waitForTimeout(4000);
await p.getByRole("tab", { name: /Ledger/ }).first().click().catch(async () => p.getByText(/^Ledger/).first().click());
await p.waitForTimeout(1500);
await p.screenshot({ path: `${OUT}/adm-1-ledger.png` });
// The Orders tab lists bills the person only shared (customers#orders since 8 Dec 2026).
await p.getByRole("tab", { name: /^Orders/ }).first().click().catch(() => p.getByRole("button", { name: /^Orders/ }).first().click());
await p.waitForTimeout(1500);
const ordersTabText = await p.locator("body").innerText();
console.log("orders tab lists shared bills:", /\bPaid\b/.test(ordersTabText) && !/No orders yet\./.test(ordersTabText) ? "yes" : "no");
await p.screenshot({ path: `${OUT}/adm-1b-orders-tab.png` });
await p.getByRole("tab", { name: /^Ledger/ }).first().click().catch(() => p.getByRole("button", { name: /^Ledger/ }).first().click());
await p.waitForTimeout(800);
console.log("ledger page text has Split 2 ways:", /Split 2 ways/.test(await p.locator("body").innerText()) ? "yes" : "no");
// The charge row opens the order drawer.
await p.getByText(/Split 2 ways/).first().click(); await p.waitForTimeout(2500);
await p.getByRole("tab", { name: /Payments/ }).first().click().catch(async () => p.getByText("Payments", { exact: true }).first().click());
await p.waitForTimeout(1500);
await p.screenshot({ path: `${OUT}/adm-2-order-payments.png` });
const body = await p.locator("body").innerText();
console.log("payments tab shows Paid by names:", /Split Test Hamza/.test(body) && /Paid by/.test(body) ? "yes" : "no");
await p.getByRole("button", { name: /^Refund$/ }).first().click(); await p.waitForTimeout(1200);
const sel = p.locator('[role="dialog"]').last().locator("select").first();
await sel.selectOption({ label: /Khata/i.test(await sel.innerText()) ? (await sel.locator("option").allTextContents()).find((t) => /Khata/i.test(t)) : undefined }).catch(() => {});
await p.waitForTimeout(600);
await p.screenshot({ path: `${OUT}/adm-3-refund-dialog.png` });
console.log("refund dialog offers Credit to:", /Credit to/.test(await p.locator("body").innerText()) ? "yes (several accounts)" : "no (one account on this order: the server knows whose)");
await browser.close();
console.log("done");
