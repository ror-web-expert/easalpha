// Add debit / credit dialog (9 Dec 2026): placeholders, both types, the toast after saving and the ledger rows.
// Usage: CUSTOMER_ID=<uuid> node scripts/debit-credit-shots.mjs <out dir>   (WEB_URL, EMAIL, PASSWORD from the environment)
import { chromium } from "playwright";
const WEB = process.env.WEB_URL || "http://localhost:3000", OUT = process.argv[2] || "tmp/debit-credit";
const EMAIL = process.env.EMAIL || "demo@easalpha.com", PASSWORD = process.env.PASSWORD || "password123", ID = process.env.CUSTOMER_ID;
const browser = await chromium.launch({ channel: "chrome", headless: true });
const p = await (await browser.newContext({ viewport: { width: 1400, height: 900 } })).newPage();
await p.goto(WEB + "/login"); await p.waitForSelector("input", { timeout: 120000 });
await p.locator('input[type="email"], input[name="email"]').first().fill(EMAIL);
await p.locator('input[type="password"]').first().fill(PASSWORD);
await p.getByRole("button", { name: /Sign in|Log in|Login/i }).first().click();
await p.waitForURL(/\/admin/, { timeout: 240000 }); await p.waitForTimeout(1500);
await p.goto(`${WEB}/admin/customers/${ID}`); await p.waitForTimeout(3500);
const toast = async () => (await p.locator("body").innerText()).match(/(Debit of[^\n]*|Credit of[^\n]*|Could not[^\n]*)/)?.[0] ?? "(no toast)";
for (const [type, amount, reason, shot] of [["increase", "150", "Mess fee test", "2-debit"], ["decrease", "150", "Undo mess fee test", "4-credit"]]) {
  await p.getByRole("button", { name: /Add debit \/ credit/ }).first().click(); await p.waitForTimeout(700);
  const d = p.locator('[role="dialog"]').last();
  await d.locator("select").first().selectOption(type); await p.waitForTimeout(300);
  await p.screenshot({ path: `${OUT}/${shot}-empty.png` });
  await d.locator('input[type="number"]').first().fill(amount);
  await d.getByPlaceholder(/e\.g\./).last().fill(reason);
  await p.screenshot({ path: `${OUT}/${shot}-filled.png` });
  await d.getByRole("button", { name: /^Save (debit|credit)$/ }).click(); await p.waitForTimeout(1800);
  console.log(type, "->", await toast());
  await p.screenshot({ path: `${OUT}/${shot}-saved.png` });
  await p.waitForTimeout(4500);
}
await browser.close();
