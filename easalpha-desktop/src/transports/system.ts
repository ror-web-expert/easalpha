// "system" transport: render the lines as monospace HTML in a hidden window and
// send it to a named OS printer through Electron's webContents.print. This is
// the fallback for printers that only have a Windows/CUPS driver.
import { BrowserWindow } from "electron";
import { renderPlainText, type EncodeOptions } from "../escpos";
import type { PaperWidth, PrintLine } from "../types";

function escapeHtml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

/** Printable width of the roll: the body of the page the driver prints. */
export function printableMm(width: PaperWidth): number {
  return width === 58 ? 48 : 72;
}

/** 0.33 mm a module (about 2.7 dots at 203 dpi, a comfortable scan) unless the symbol with its quiet zones would not fit. */
const MODULE_MM = 0.33;
const QUIET_ZONE_MODULES = 10;

/** The module size that fits `modules` bars plus a quiet zone each side inside `bodyMm`, capped at MODULE_MM. */
export function barcodeModuleMm(modules: number, bodyMm: number): number {
  return Math.min(MODULE_MM, bodyMm / (modules + 2 * QUIET_ZONE_MODULES));
}

/**
 * The bars of a Code 128 pattern ("1" bar, "0" space) as an SVG the driver prints as a graphic. The module scales down
 * so the symbol and its quiet zones never pass the printable width: at 0.33 mm a 14-character receipt number is
 * 62 mm, wider than the 48 mm body of a 58 mm roll, where a driver would clip the end off the symbol.
 */
export function barcodeSvg(bars: string, bodyMm: number, heightMm = 12): string {
  const mm = barcodeModuleMm(bars.length, bodyMm);
  const rects: string[] = [];
  for (let i = 0; i < bars.length; i++) {
    if (bars[i] !== "1") continue;
    const start = i;
    while (bars[i + 1] === "1") i++;
    rects.push(`<rect x="${(start * mm).toFixed(3)}" y="0" width="${((i - start + 1) * mm).toFixed(3)}" height="${heightMm}"/>`);
  }
  const w = (bars.length * mm).toFixed(2);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}mm" height="${heightMm}mm" viewBox="0 0 ${w} ${heightMm}" shape-rendering="crispEdges">${rects.join("")}</svg>`;
}

/** Blank paper after the last row, so a driver that cuts at the end of the page does not cut through the text. */
export const CUT_MARGIN_MM = 12;

/**
 * The page to print on: the roll's width and exactly as long as the receipt (pixels at 96 a inch, in microns, the
 * unit Electron takes). Chromium has no "auto" page height: with @page size "80mm auto" it printed on the driver's
 * default page, so a long receipt was split over two pages (cut, or half printed, in the middle) and a short one
 * fed out a page of blank paper. Never shorter than 50 mm, never longer than 3 m (the longest most drivers allow).
 */
export function pageSizeMicrons(width: PaperWidth, contentPx: number): { width: number; height: number } {
  const mm = Math.ceil((Math.max(0, contentPx) * 25.4) / 96) + 1;
  return { width: width * 1000, height: Math.min(3000, Math.max(50, mm)) * 1000 };
}

export function linesToHtml(lines: PrintLine[], width: PaperWidth, options: EncodeOptions = {}): string {
  const paperMm = printableMm(width);
  // 1.5 mm a character, the printer's own font A, so charsPerLine(width) columns fill the printable area exactly
  // (12 px Courier is 7.2 px a character: 48 columns ran to 91 mm and the right edge fell off an 80 mm roll).
  const fontPx = 9.5;
  // Text rows go in <pre> blocks; a barcode whose bars the web app sent is drawn between them as a graphic.
  // A blank row is a single space: a text-mode driver (Generic / Text Only) only moves down for text it is given.
  const blocks: string[] = [];
  let pending: PrintLine[] = [];
  const flush = () => {
    if (!pending.length) return;
    blocks.push(`<pre>${escapeHtml(renderPlainText(pending, width).map((r) => r || " ").join("\n"))}</pre>`);
    pending = [];
  };
  for (const line of lines) {
    if ("barcode" in line && options.barcode === "off") {
      // The printer is marked as having no barcode: the number as a text row, like the ESC/POS path.
      pending.push({ text: line.barcode, align: "center" });
    } else if ("barcode" in line && line.bars) {
      flush();
      blocks.push(`<div class="bc">${barcodeSvg(line.bars, paperMm)}</div>`);
      pending.push({ text: line.barcode, align: "center" });
    } else pending.push(line);
  }
  flush();
  return `<!doctype html><html><head><meta charset="utf-8"><title>Print</title>
<style>
  @page { margin: 0; }
  html, body { margin: 0; padding: 0; background: #fff; }
  body { width: ${paperMm}mm; padding: 2mm 0 ${CUT_MARGIN_MM}mm ${width === 58 ? 2 : 3}mm; }
  pre { margin: 0; font: ${fontPx}px/1.25 "Courier New", Consolas, monospace; white-space: pre; color: #000; }
  .bc { text-align: center; padding: 1mm 0; }
  .bc svg { display: inline-block; max-width: 100%; height: auto; }
</style></head><body>${blocks.join("")}</body></html>`;
}

export async function listSystemPrinters(): Promise<{ name: string; displayName: string }[]> {
  const win = BrowserWindow.getAllWindows()[0] ?? new BrowserWindow({ show: false });
  const list = await win.webContents.getPrintersAsync();
  return list.map((p) => ({ name: p.name, displayName: p.displayName || p.name }));
}

export function sendToSystemPrinter(systemName: string | undefined, lines: PrintLine[], width: PaperWidth, options: EncodeOptions = {}): Promise<void> {
  return new Promise((resolve, reject) => {
    const win = new BrowserWindow({ show: false, webPreferences: { sandbox: true, contextIsolation: true } });
    const html = linesToHtml(lines, width, options);
    const url = "data:text/html;charset=utf-8," + encodeURIComponent(html);
    const timer = setTimeout(() => {
      win.destroy();
      reject(new Error("System print did not finish within 30 s"));
    }, 30000);
    win.webContents.once("did-finish-load", async () => {
      let contentPx = 0;
      try {
        contentPx = Number(await win.webContents.executeJavaScript("Math.ceil(document.documentElement.scrollHeight)")) || 0;
      } catch {
        /* the page size falls back to 50 mm minimum; the driver still prints */
      }
      win.webContents.print(
        {
          silent: true,
          printBackground: false,
          deviceName: systemName || undefined,
          margins: { marginType: "none" },
          pageSize: pageSizeMicrons(width, contentPx),
          scaleFactor: 100,
        },
        (success, failureReason) => {
          clearTimeout(timer);
          win.destroy();
          success ? resolve() : reject(new Error(failureReason || "System print failed"));
        },
      );
    });
    win.webContents.once("did-fail-load", (_e, _code, desc) => {
      clearTimeout(timer);
      win.destroy();
      reject(new Error(`Could not render print page: ${desc}`));
    });
    void win.loadURL(url);
  });
}
