// Captures the marketing screenshots from the production Demo Cafe (rich data, product pictures, the simple till)
// into easalpha-web/public/marketing/. Needs PASSWORD (the demo owner's). Leaves nothing behind: the cart is never
// placed, and the "Shot ..." devices are removed at the end.
import { chromium } from "playwright";
import fs from "node:fs";
const WEB = process.env.WEB ?? "https://easalpha.com", API = process.env.API ?? "https://api.easalpha.com/api/v1";
const EMAIL = process.env.EMAIL ?? "demo@easalpha.com", PASSWORD = process.env.PASSWORD, PIN = process.env.PIN ?? "1111";
const OUT = process.env.OUT ?? new URL("../easalpha-web/public/marketing/", import.meta.url).pathname; fs.mkdirSync(OUT, { recursive: true });
const ONLY = process.argv.slice(2).filter((a) => !a.startsWith("-"));
const want = (n) => !ONLY.length || ONLY.includes(n);
const UA = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36";
const api = async (path, { method = "GET", token, body } = {}) => { const r = await fetch(API + path, { method, headers: { "Content-Type": "application/json", "User-Agent": UA, ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined }); let j = null; try { j = await r.json(); } catch {} return { status: r.status, j }; };
const login = await api("/auth/login", { method: "POST", body: { email: EMAIL, password: PASSWORD } }); const T = login.j?.access_token;
if (!T) { console.error("login failed", login.status); process.exit(1); }
const cleanup = async () => { for (const d of (await api("/devices", { token: T })).j?.data || []) if (/^Shot /.test(d.name)) await api(`/devices/${d.id}`, { method: "DELETE", token: T }); };
await cleanup();
// Scrollbars stay hidden (the default): in a small marketing picture they read as clutter.
const browser = await chromium.launch({ channel: "chrome", headless: true });
const shot = async (page, name, opts = {}) => { if (!want(name)) return; await page.waitForTimeout(opts.wait ?? 2000); await page.mouse.move(0, 0); await page.screenshot({ path: OUT + name + ".png", fullPage: false }); console.log("shot", name); };
const ctx = (vp, extra = {}) => browser.newContext({ viewport: vp, deviceScaleFactor: 2, userAgent: UA, ...extra });
try {
  // Admin
  const adminShots = [["/admin", "admin-dashboard"], ["/admin/orders", "admin-orders"], ["/admin/products/catalog", "admin-catalog"], ["/admin/inventory/stock-in-hand", "admin-stock"], ["/admin/inventory-reports/deduction-health", "admin-deduction-health"],
    ["/admin/reports/grand", "admin-grand-report"], ["/admin/finance/dashboard", "admin-finance"], ["/admin/finance/balance-sheet", "admin-balance-sheet"], ["/admin/payroll/fingerprint", "admin-attendance"], ["/admin/suppliers/ledger", "admin-supplier-ledger"],
    ["/admin/settings/whatsapp", "admin-whatsapp"], ["/admin/staff/roles", "admin-permissions"], ["/admin/reports/sales-calendar", "admin-sales-calendar"]];
  if (adminShots.some(([, n]) => want(n))) {
    const admin = await ctx({ width: 1440, height: 900 }); const a = await admin.newPage();
    await a.goto(WEB + "/login"); await a.waitForSelector("input[type=email]", { timeout: 60000 }); await a.fill("input[type=email]", EMAIL); await a.fill("input[type=password]", PASSWORD);
    await a.getByRole("button", { name: "Log in" }).click(); await a.waitForURL(/\/admin/, { timeout: 60000 });
    for (const [path, name] of adminShots) {
      if (!want(name)) continue;
      await a.goto(WEB + path, { waitUntil: "networkidle" }).catch(() => {}); await a.waitForTimeout(1200);
      await a.getByText("Last 30 days", { exact: true }).first().click({ timeout: 2000 }).catch(() => {});
      const preset = a.locator("select").filter({ hasText: "Last 30 days" }).first();
      if (await preset.count().catch(() => 0)) await preset.selectOption({ label: "Last 30 days" }).catch(() => {});
      // The catalog's Favourites tab: the items a cashier sees first, with no test leftovers.
      if (name === "admin-catalog") { await a.getByRole("tab", { name: /Favou?rites/ }).or(a.getByRole("button", { name: /Favou?rites/ })).first().click({ timeout: 3000 }).catch(() => a.getByText("Favorites", { exact: true }).first().click({ timeout: 3000 }).catch(() => {})); await a.waitForTimeout(1500); }
      await a.waitForTimeout(1500); await shot(a, name);
    }
    await admin.close();
  }
  // Till (simple mode is on for the live Demo Cafe)
  if (["pos-home", "pos-till", "pos-payment", "pos-orders"].some(want)) {
    const till = await api("/devices", { method: "POST", token: T, body: { name: "Shot till", kind: "till" } });
    const pos = await ctx({ width: 1366, height: 768 }); const t = await pos.newPage();
    await t.goto(WEB + "/pos/pair", { waitUntil: "domcontentloaded" }); await t.waitForSelector("button", { timeout: 60000 }); await t.waitForTimeout(3000);
    for (let tries = 0; tries < 3 && !/\/pos\/pin/.test(t.url()); tries++) {
      for (const d of till.j.pairing_code) { await t.getByRole("button", { name: d, exact: true }).first().click(); await t.waitForTimeout(150); }
      await t.getByRole("button", { name: "Pair" }).click(); await t.waitForURL(/\/pos\/pin/, { timeout: 30000 }).catch(() => {});
    }
    await t.waitForTimeout(2500); for (const d of PIN) { await t.getByRole("button", { name: d, exact: true }).first().click(); await t.waitForTimeout(300); }
    await t.getByTestId("new-order-tile").waitFor({ timeout: 60000 }); await t.waitForTimeout(2000);
    await t.getByTestId("new-order-tile").click(); await t.waitForURL(/\/pos$/, { timeout: 60000 }); await t.getByRole("button", { name: /Order & Pay/ }).waitFor({ timeout: 60000 }); await t.waitForTimeout(2000);
    await t.getByRole("button", { name: "Walk-in" }).first().click().catch(() => {});
    const add = async (name) => {
      await t.getByRole("searchbox").first().fill(name); await t.waitForTimeout(1200);
      await t.getByTestId("item-grid").getByRole("button", { name: new RegExp(name) }).first().click(); await t.waitForTimeout(1200);
      if (await t.getByText("Back to menu").isVisible().catch(() => false)) { await t.getByRole("button", { name: /Add to order/ }).click(); await t.waitForTimeout(800); }
    };
    for (const n of ["Zinger Burger", "Chicken Tikka", "Chai"]) await add(n).catch((e) => console.log("add failed", n, String(e).slice(0, 80)));
    await t.getByRole("searchbox").first().fill(""); await t.waitForTimeout(600);
    // The waiter first, so no "Waiter required" message sits on the payment page.
    await t.keyboard.press("F6"); await t.waitForTimeout(1500);
    await t.locator('[role="dialog"] button[aria-pressed]').first().click().catch(() => {}); await t.waitForTimeout(1000);
    await t.getByText("Favourites", { exact: true }).first().click().catch(() => {}); await t.waitForTimeout(3500);
    console.log("tile photos:", await t.getByTestId("item-grid").locator("img").count(), "of", await t.getByTestId("item-grid").getByRole("button").count(), "tiles; first image_key:", await t.getByTestId("item-grid").locator("img").first().getAttribute("src").catch(() => null));
    await shot(t, "pos-till");
    await t.getByRole("button", { name: /Order & Pay/ }).click(); await t.waitForTimeout(2500);
    if (await t.getByText(/Who took this order\?/).isVisible().catch(() => false)) { await t.locator('[role="dialog"] button[aria-pressed]').first().click(); await t.waitForTimeout(800); await t.getByRole("button", { name: /Order & Pay/ }).click(); await t.waitForTimeout(2500); }
    await t.getByRole("button", { name: /^Cash/ }).first().click().catch(() => {}); await t.waitForTimeout(800);
    await shot(t, "pos-payment");
    // One real order, placed unpaid so Orders shows its lines and buttons; voided at the end.
    const unp = t.getByRole("button", { name: /pay later/ });
    if (await unp.isVisible().catch(() => false)) {
      await unp.click(); await t.getByTestId("confirmed-token").waitFor({ timeout: 60000 }).catch(() => {}); await t.waitForTimeout(2500);
      // the print message, if any, closes before the shot
      for (const x of await t.locator(".toast-card button[aria-label='Close']").all().catch(() => [])) await x.click().catch(() => {});
      await t.waitForTimeout(600); await shot(t, "pos-confirmed");
      global.testToken = await t.getByTestId("confirmed-token").innerText().catch(() => null);
      await t.getByRole("button", { name: "View order" }).click(); await t.waitForURL(/\/pos\/orders/, { timeout: 60000 }); await t.waitForTimeout(2000);
      // Two more orders, so the kitchen, Orders and Home show a shift at work rather than one ticket; all voided at the end.
      global.testTokens = [global.testToken];
      for (const items of [["Chicken Biryani", "Cold Drink"], ["Seekh Kabab", "Fries", "Chai"]]) {
        await t.getByRole("button", { name: /New order/ }).first().click(); await t.waitForURL(/\/pos$/, { timeout: 60000 }); await t.getByRole("button", { name: /Order & Pay/ }).waitFor({ timeout: 60000 }); await t.waitForTimeout(1500);
        await t.getByRole("button", { name: "Walk-in" }).first().click().catch(() => {});
        for (const n of items) await add(n).catch((e) => console.log("add failed", n, String(e).slice(0, 80)));
        await t.getByRole("searchbox").first().fill(""); await t.waitForTimeout(400);
        await t.keyboard.press("F6"); await t.waitForTimeout(1500);
        await t.locator('[role="dialog"] button[aria-pressed]').first().click().catch(() => {}); await t.waitForTimeout(800);
        await t.getByRole("button", { name: /Order & Pay/ }).click(); await t.waitForTimeout(2500);
        if (await t.getByText(/Who took this order\?/).isVisible().catch(() => false)) { await t.locator('[role="dialog"] button[aria-pressed]').first().click(); await t.waitForTimeout(800); await t.getByRole("button", { name: /Order & Pay/ }).click(); await t.waitForTimeout(2500); }
        await t.getByRole("button", { name: /pay later/ }).click(); await t.getByTestId("confirmed-token").waitFor({ timeout: 60000 }).catch(() => {}); await t.waitForTimeout(1500);
        global.testTokens.push(await t.getByTestId("confirmed-token").innerText().catch(() => null));
        for (const x of await t.locator(".toast-card button[aria-label='Close']").all().catch(() => [])) await x.click().catch(() => {});
        await t.getByRole("button", { name: "View order" }).click(); await t.waitForURL(/\/pos\/orders/, { timeout: 60000 }); await t.waitForTimeout(2000);
      }
      await t.waitForTimeout(2500); await shot(t, "pos-orders");
      await t.getByRole("button", { name: /^Home$/ }).first().click().catch(() => t.goto(WEB + "/pos/home")); await t.getByTestId("new-order-tile").waitFor({ timeout: 60000 }); await t.waitForTimeout(4000);
      await shot(t, "pos-home");
    }
    await pos.close();
  }
  // Kitchen
  if (want("kitchen-display")) {
    const kds = await api("/devices", { method: "POST", token: T, body: { name: "Shot kitchen", kind: "kitchen" } });
    const kitchen = await ctx({ width: 1366, height: 768 }); const k = await kitchen.newPage();
    await k.goto(WEB + "/pos/pair", { waitUntil: "domcontentloaded" }); await k.waitForSelector("button", { timeout: 60000 }); await k.waitForTimeout(3000);
    for (const d of kds.j.pairing_code) { await k.getByRole("button", { name: d, exact: true }).first().click(); await k.waitForTimeout(150); }
    await k.getByRole("button", { name: "Pair" }).click(); await k.waitForURL(/\/pos\/pin/, { timeout: 30000 }).catch(() => {}); await k.waitForTimeout(2500);
    for (const pin of [process.env.KITCHEN_PIN ?? "3333", "1111", "9999"]) {
      for (const d of pin) { await k.getByRole("button", { name: d, exact: true }).first().click(); await k.waitForTimeout(300); }
      const ok = await k.waitForURL(/\/kitchen/, { timeout: 15000 }).then(() => true).catch(() => false);
      if (ok) break; await k.waitForTimeout(1500);
    }
    if (/\/kitchen/.test(k.url())) {
      await k.waitForTimeout(4000);
      // The strip of recently cancelled or changed tickets is live news, not the screen: left out of the picture.
      await k.evaluate(() => { for (const b of document.querySelectorAll("b.uppercase")) b.closest("div.shrink-0")?.parentElement?.remove(); });
      // Tickets left open for hours by other testing on the demo are not this shift: left out, and the header count follows.
      await k.evaluate(() => {
        let kept = 0;
        for (const a of document.querySelectorAll("article")) { const m = /^(\d+):(\d\d)$/.exec(a.querySelector("span.font-mono")?.textContent?.trim() ?? ""); if (m && Number(m[1]) >= 60) a.remove(); else kept++; }
        for (const sp of document.querySelectorAll("span")) if (/^\d+ orders/.test(sp.textContent ?? "")) sp.textContent = sp.textContent.replace(/^\d+/, String(kept));
      });
      await shot(k, "kitchen-display", { wait: 500 });
    } else console.log("kitchen not reached:", k.url());
    await kitchen.close();
  }
  // Storefront and rider
  if (want("storefront-phone") || want("rider-pair")) {
    const phone = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, userAgent: UA }); const p = await phone.newPage();
    await p.goto(WEB + "/store/demo-cafe", { waitUntil: "networkidle" }).catch(() => {}); await shot(p, "storefront-phone", { wait: 3000 });
    await p.goto(WEB + "/rider/pair", { waitUntil: "networkidle" }).catch(() => {}); await shot(p, "rider-pair", { wait: 2000 });
    await phone.close();
  }
  if (want("storefront-desktop")) { const desk = await ctx({ width: 1440, height: 900 }); const s = await desk.newPage(); await s.goto(WEB + "/store/demo-cafe", { waitUntil: "networkidle" }).catch(() => {}); await shot(s, "storefront-desktop", { wait: 3000 }); await desk.close(); }
} catch (e) { console.log("CAPTURE ERROR:", String(e).slice(0, 400)); }
await browser.close();
// Void the order the capture placed ("Shot" test order), by its token on today's orders.
for (const token of (global.testTokens ?? [global.testToken]).filter(Boolean)) {
  const day = await api(`/orders?q=${encodeURIComponent(token)}`, { token: T });
  const mine = (day.j?.data ?? []).filter((o) => o.label === token && !["voided", "paid", "closed", "refunded"].includes(o.status));
  for (const o of mine) console.log("voided test order", o.label, (await api(`/orders/${o.id}/void`, { method: "POST", token: T, body: { reason: "Marketing screenshot test order" } })).status);
  if (!mine.length) console.log("test order not found to void:", token);
}
await cleanup();
// A new version on the picture addresses, so browsers drop the copies they saved.
if (!process.env.OUT) { const d = new Date(); const v = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, "0")}${String(d.getDate()).padStart(2, "0")}${String(d.getHours()).padStart(2, "0")}${String(d.getMinutes()).padStart(2, "0")}`; const f = new URL("../easalpha-web/src/components/site/shots-version.ts", import.meta.url).pathname; fs.writeFileSync(f, fs.readFileSync(f, "utf8").replace(/SHOTS_VERSION = "[^"]*"/, `SHOTS_VERSION = "${v}"`)); console.log("shots version", v); }
console.log("done");
