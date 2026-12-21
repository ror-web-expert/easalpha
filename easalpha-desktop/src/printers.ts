// Printer selection and dispatch. Used by both the renderer bridge (IPC) and
// the LAN print server, so the two paths behave identically.
import { encodeLines } from "./escpos";
import { loadSettings } from "./settings";
import { sendToNetworkPrinter } from "./transports/network";
import { sendRawToSystemPrinter } from "./transports/raw";
import { sendToSystemPrinter } from "./transports/system";
import { sendToUsbPrinter } from "./transports/usb";
import type { PrintJob, PrintLine, PrintResult, PrinterConfig, PrinterInfo } from "./types";

export function listPrinters(): PrinterInfo[] {
  return loadSettings().printers.map((p) => ({ id: p.id, name: p.name, kind: p.kind, width: p.width, role: p.role }));
}

/** printerId, else a printer whose role matches the job role, else the first printer. */
export function choosePrinter(job: Pick<PrintJob, "role" | "printerId">, printers: PrinterConfig[]): PrinterConfig | undefined {
  if (job.printerId) {
    const byId = printers.find((p) => p.id === job.printerId);
    if (byId) return byId;
  }
  const byRole = printers.find((p) => p.role === job.role);
  if (byRole) return byRole;
  if (job.role === "report") {
    // Reports go to the receipt printer when one is marked.
    const receipt = printers.find((p) => p.role === "receipt");
    if (receipt) return receipt;
  }
  return printers[0];
}

function validLines(lines: unknown): lines is PrintLine[] {
  if (!Array.isArray(lines)) return false;
  return lines.every((l) => l && typeof l === "object");
}

// One job at a time per printer. The till, a second till through the print server and a reprint could send at once;
// a network printer takes one connection at a time and a queue can interleave two jobs, half of each on the paper.
const queues = new Map<string, Promise<unknown>>();

export function printerKey(p: PrinterConfig): string {
  if (p.kind === "network") return `network:${p.host ?? ""}:${p.port ?? 9100}`;
  if (p.kind === "usb") return `usb:${p.vendorId ?? ""}:${p.productId ?? ""}`;
  return `system:${p.systemName ?? ""}`;
}

/** Runs `job` after every earlier job for the same printer has finished (or failed). */
export function queued<T>(key: string, job: () => Promise<T>): Promise<T> {
  const prev = queues.get(key) ?? Promise.resolve();
  const next = prev.then(job, job);
  const tail = next.catch(() => undefined);
  queues.set(key, tail);
  void tail.then(() => {
    if (queues.get(key) === tail) queues.delete(key);
  });
  return next;
}

/** Transports, swappable in the tests. */
export const transports = { network: sendToNetworkPrinter, usb: sendToUsbPrinter, raw: sendRawToSystemPrinter, driver: sendToSystemPrinter };

export function printToPrinter(printer: PrinterConfig, lines: PrintLine[]): Promise<void> {
  return queued(printerKey(printer), () => sendNow(printer, lines));
}

async function sendNow(printer: PrinterConfig, lines: PrintLine[]): Promise<void> {
  const options = { barcode: printer.barcode };
  switch (printer.kind) {
    case "network": {
      await transports.network(printer.host ?? "", printer.port ?? 9100, encodeLines(lines, printer.width, options));
      return;
    }
    case "usb": {
      await transports.usb(printer.vendorId, printer.productId, encodeLines(lines, printer.width, options));
      return;
    }
    case "system": {
      if (printer.systemMode === "driver") return transports.driver(printer.systemName, lines, printer.width, options);
      try {
        await transports.raw(printer.systemName, encodeLines(lines, printer.width, options));
      } catch (rawErr) {
        // A driver that refuses RAW jobs (some Windows "v4" drivers) still prints the page; the cut is then the driver's.
        try {
          await transports.driver(printer.systemName, lines, printer.width, options);
        } catch {
          throw rawErr;
        }
        console.warn(`[print] raw print to ${printer.name} failed, printed as a driver page instead:`, rawErr);
      }
      return;
    }
  }
}

export const NO_PRINTER_ERROR = "No printer has been added on this computer yet, so nothing printed. Open the EasAlpha menu, choose Printers and add the receipt printer, then print again.";

export async function print(job: PrintJob): Promise<PrintResult> {
  try {
    if (!job || typeof job !== "object") return { ok: false, error: "Print job is missing" };
    if (!validLines(job.lines)) return { ok: false, error: "Print job has no lines" };
    const printers = loadSettings().printers;
    // Words a cashier can act on (owner's report, 22 Dec 2026: "No printers are set up. Open Printers from the app
    // menu to add one." meant nothing to the counter). The web till shows them with an Open Printers button.
    if (printers.length === 0) return { ok: false, error: NO_PRINTER_ERROR };
    const printer = choosePrinter(job, printers);
    if (!printer) return { ok: false, error: "No printer on this computer is set to print this, so nothing printed. Open the EasAlpha menu, choose Printers and pick one for it, then print again." };
    const copies = Math.min(10, Math.max(1, Math.floor(Number(job.copies) || 1)));
    for (let i = 0; i < copies; i++) {
      await printToPrinter(printer, job.lines);
    }
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) };
  }
}

export function testPrintLines(printer: PrinterConfig, extra: string): PrintLine[] {
  return [
    { text: "EasAlpha POS", align: "center", bold: true, size: 2 },
    { text: "Test print", align: "center" },
    { divider: true },
    { text: `Printer: ${printer.name}` },
    { text: `Kind: ${printer.kind}   Width: ${printer.width} mm` },
    { text: `Role: ${printer.role ?? "none"}   Barcode: ${printer.barcode ?? "code128"}` },
    ...(printer.kind === "system" ? [{ text: `Send as: ${printer.systemMode === "driver" ? "driver page" : "raw ESC/POS"}` }] : []),
    { text: extra },
    { divider: true },
    { text: "Left" },
    { text: "Centre", align: "center" },
    { text: "Right", align: "right" },
    { text: "Bold", bold: true },
    { text: "Large", size: 2 },
    { qr: "https://easalpha.com" },
    // A receipt-number-shaped value: a scan should read exactly this, with no "{B" in front, else switch the mode.
    { barcode: "261106-TEST-1" },
    { text: "Non-ASCII prints as ? for now: ?????", align: "center" },
    { feed: 3 },
    { cut: true },
  ];
}

export async function testPrint(printerId: string): Promise<PrintResult> {
  const printer = loadSettings().printers.find((p) => p.id === printerId);
  if (!printer) return { ok: false, error: "Printer not found" };
  try {
    await printToPrinter(printer, testPrintLines(printer, new Date().toLocaleString()));
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) };
  }
}
