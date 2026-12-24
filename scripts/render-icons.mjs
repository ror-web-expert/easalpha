// Rasterises the brand mark into the PWA icons and an OG image (no native image library needed).
import { chromium } from "playwright";
import fs from "node:fs";
const PUB = new URL("../easalpha-web/public/", import.meta.url).pathname;
const svg = fs.readFileSync(PUB + "brand/logo-mark.svg", "utf8");
const browser = await chromium.launch({ channel: "chrome", headless: true });
for (const size of [192, 512, 64, 32]) {
  const page = await browser.newPage({ viewport: { width: size, height: size } });
  await page.setContent(`<html><body style="margin:0;background:transparent">${svg.replace('width="64" height="64"', `width="${size}" height="${size}"`)}</body></html>`);
  await page.screenshot({ path: PUB + (size === 64 ? "favicon-64.png" : size === 32 ? "favicon-32.png" : `icon-${size}.png`), omitBackground: true });
  await page.close();
}
// Maskable icons: the band fills the whole square (the launcher crops it) and the mark sits in the safe middle.
const inner = svg.replace(/<rect x="4" y="4"[^>]*\/>/, "");
for (const size of [192, 512]) {
  const page = await browser.newPage({ viewport: { width: size, height: size } });
  const m = Math.round(size * 0.58);
  await page.setContent(`<html><body style="margin:0;width:${size}px;height:${size}px;display:grid;place-items:center;background:linear-gradient(135deg,#0B1F3A,#0F766E)">${inner.replace('width="64" height="64"', `width="${m}" height="${m}"`)}</body></html>`);
  await page.screenshot({ path: PUB + `icon-maskable-${size}.png` });
  await page.close();
}
// The desktop app's icon is the same 512 px mark.
fs.copyFileSync(PUB + "icon-512.png", new URL("../easalpha-desktop/build/icon.png", import.meta.url).pathname);
const logo = fs.readFileSync(PUB + "brand/logo-white.svg", "utf8");
const og = await browser.newPage({ viewport: { width: 1200, height: 630 } });
await og.setContent(`<html><body style="margin:0;width:1200px;height:630px;display:flex;flex-direction:column;justify-content:center;padding:80px;box-sizing:border-box;background:linear-gradient(135deg,#0B1F3A,#0F766E);font-family:Inter,Roboto,Segoe UI,Arial,sans-serif;color:#fff">
  <div style="width:390px">${logo.replace('width="300" height="64"', 'width="450" height="96"')}</div>
  <div style="font-size:56px;font-weight:700;line-height:1.15;margin-top:36px;letter-spacing:-0.5px">The restaurant POS for any restaurant, anywhere</div>
  <div style="height:6px;width:120px;background:#FF7A1A;border-radius:3px;margin-top:28px"></div><div style="font-size:28px;opacity:.9;margin-top:18px">Till, kitchen, inventory, accounts, payroll, riders and WhatsApp. Works offline.</div></body></html>`);
await og.screenshot({ path: PUB + "og.png" });
await browser.close();
console.log("icons:", fs.readdirSync(PUB).filter((f) => /icon|favicon|og\.png/.test(f)).join(", "));
