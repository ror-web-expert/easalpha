// Prints /setup-guide/print to public/setup-guide.pdf (the Download as PDF button on /setup-guide serves it).
// Usage: node scripts/setup-guide-pdf.mjs   (WEB_URL for another server; run against a server with the images built)
import { chromium } from "playwright";
const WEB = process.env.WEB_URL || "http://localhost:3000";
const OUT = process.env.OUT || "easalpha-web/public/setup-guide.pdf";
const browser = await chromium.launch({ channel: "chrome", headless: true });
const p = await (await browser.newContext()).newPage();
await p.goto(WEB + "/setup-guide/print", { waitUntil: "networkidle", timeout: 300000 });
await p.evaluate(async () => { for (let y = 0; y < document.body.scrollHeight; y += 600) { window.scrollTo(0, y); await new Promise((r) => setTimeout(r, 60)); } window.scrollTo(0, 0); });
await p.waitForTimeout(3000);
await p.pdf({ path: OUT, format: "A4", printBackground: true, margin: { top: "14mm", bottom: "14mm", left: "0", right: "0" },
  displayHeaderFooter: true, headerTemplate: "<span></span>",
  footerTemplate: '<div style="width:100%;text-align:center;font-size:8px;color:#94a3b8;">easalpha.com/setup-guide &nbsp;·&nbsp; <span class="pageNumber"></span>/<span class="totalPages"></span></div>' });
console.log("wrote", OUT);
await browser.close();
