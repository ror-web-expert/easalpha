import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { CMD, encodeLines } from "./escpos";
import { NO_PRINTER_ERROR, print, printToPrinter, queued, transports } from "./printers";
import { initSettings, loadSettings, saveSettings } from "./settings";
import { sendToNetworkPrinter } from "./transports/network";
import { RAW_PS1, rawCommand, sendRawToSystemPrinter } from "./transports/raw";
import { CUT_MARGIN_MM, linesToHtml, pageSizeMicrons } from "./transports/system";
import type { PrintLine, PrinterConfig } from "./types";

// Client report, 5 Dec 2026: receipts were not cut, and sometimes only half printed, on the web and the desktop app.

/** A long receipt: 80 item rows, feed, cut, as the web app sends. */
const receipt: PrintLine[] = [
  { text: "EasAlpha Cafe", align: "center", bold: true, size: 2 },
  { divider: true },
  ...Array.from({ length: 80 }, (_, i) => ({ text: `${i + 1} x Item number ${i + 1}`.padEnd(40) + "Rs 100" })),
  { divider: true },
  { text: "TOTAL Rs 8,000", bold: true, size: 2 },
  { barcode: "261205-MAIN-42" },
  { feed: 3 },
  { cut: true },
];

test("the cut feeds the paper to the cutter first (GS V 66 0), and comes last after the receipt's own feed", () => {
  assert.deepEqual([...CMD.partialCut], [0x1d, 0x56, 0x42, 0x00]);
  const out = encodeLines(receipt, 80);
  assert.equal(out.indexOf(CMD.partialCut), out.length - CMD.partialCut.length);
  assert.ok(out.indexOf(Buffer.from([0x1b, 0x64, 0x03])) < out.indexOf(CMD.partialCut));
  // The old GS V 1, which cut through the last lines of a receipt, is gone.
  assert.equal(out.indexOf(Buffer.from([0x1d, 0x56, 0x01])), -1);
});

/** A fake ESC/POS printer on 127.0.0.1 that reads slowly, like a printer printing as it goes. */
async function slowPrinter(chunkDelayMs: number, closeWhenDone = true) {
  const jobs: Buffer[] = [];
  const server = net.createServer((sock) => {
    const parts: Buffer[] = [];
    sock.on("data", (d) => {
      parts.push(d);
      sock.pause();
      setTimeout(() => sock.resume(), chunkDelayMs);
    });
    sock.on("end", () => {
      jobs.push(Buffer.concat(parts));
      if (closeWhenDone) sock.end();
    });
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  const port = (server.address() as net.AddressInfo).port;
  return { port, jobs, close: () => new Promise<void>((r) => server.close(() => r())) };
}

test("a network printer that reads slowly still gets every byte, cut included", async () => {
  const p = await slowPrinter(40);
  const data = Buffer.concat([encodeLines(receipt, 80), Buffer.alloc(300_000, 0x20), CMD.partialCut]);
  await sendToNetworkPrinter("127.0.0.1", p.port, data);
  await p.close();
  assert.equal(p.jobs.length, 1);
  assert.equal(p.jobs[0].length, data.length);
  assert.ok(p.jobs[0].subarray(-4).equals(CMD.partialCut));
});

test("a network printer that never closes its side does not hang the till", async () => {
  const p = await slowPrinter(0, false);
  const started = Date.now();
  await sendToNetworkPrinter("127.0.0.1", p.port, encodeLines(receipt, 80), 5000, 300);
  assert.ok(Date.now() - started < 2000);
  await p.close();
  assert.equal(p.jobs.length, 1);
});

test("an unreachable network printer says so", async () => {
  const p = await slowPrinter(0);
  await p.close();
  await assert.rejects(sendToNetworkPrinter("127.0.0.1", p.port, Buffer.from("x")), /Cannot reach printer/);
});

test("two jobs at once to one printer print one after the other, never mixed", async () => {
  const p = await slowPrinter(5);
  const printer: PrinterConfig = { id: "a", name: "Counter", kind: "network", width: 80, host: "127.0.0.1", port: p.port };
  const a: PrintLine[] = [{ text: "AAAA ".repeat(9) }, ...receipt];
  const b: PrintLine[] = [{ text: "BBBB ".repeat(9) }, ...receipt];
  await Promise.all([printToPrinter(printer, a), printToPrinter(printer, b), printToPrinter(printer, a)]);
  await p.close();
  assert.equal(p.jobs.length, 3);
  for (const job of p.jobs) {
    assert.ok(job.subarray(-4).equals(CMD.partialCut));
    assert.ok(!(job.includes(Buffer.from("AAAA")) && job.includes(Buffer.from("BBBB"))));
  }
});

test("the queue runs the next job after a failed one", async () => {
  const order: string[] = [];
  const first = queued("k", async () => { order.push("1"); throw new Error("jam"); });
  const second = queued("k", async () => { order.push("2"); return "ok"; });
  await assert.rejects(first, /jam/);
  assert.equal(await second, "ok");
  assert.deepEqual(order, ["1", "2"]);
});

test("raw commands: PowerShell with the printer in the environment on Windows, lp -o raw elsewhere", () => {
  const win = rawCommand("win32", "Bar's POS-80", "C:\\t\\job.bin", "C:\\data");
  assert.equal(win.file, "powershell.exe");
  assert.equal(win.args.at(-1), RAW_PS1);
  assert.ok(!win.args.join(" ").includes("Bar's"));
  assert.equal(win.env?.EA_RAW_PRINTER, "Bar's POS-80");
  assert.equal(win.env?.EA_RAW_FILE, "C:\\t\\job.bin");
  assert.match(win.env?.EA_RAW_DLL ?? "", /easalpha-raw-\d+\.dll$/);
  assert.deepEqual(rawCommand("linux", "POS80", "/tmp/j", "/x"), { file: "lp", args: ["-d", "POS80", "-o", "raw", "/tmp/j"] });
  assert.deepEqual(rawCommand("darwin", "", "/tmp/j", "/x"), { file: "lp", args: ["-o", "raw", "/tmp/j"] });
});

// The stand-in is a shell script for `lp`; Windows sends through PowerShell instead (its command is checked above).
test("raw print hands the exact ESC/POS bytes to the OS queue and cleans up the job file", { skip: process.platform === "win32" }, async () => {
  // A stand-in `lp` that copies the job where the test can read it.
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ea-lp-"));
  const got = path.join(dir, "got.bin");
  fs.writeFileSync(path.join(dir, "lp"), `#!/bin/sh\nfor a; do last="$a"; done\ncp "$last" "${got}"\necho "$@" > "${got}.args"\n`, { mode: 0o755 });
  const oldPath = process.env.PATH;
  process.env.PATH = `${dir}:${oldPath}`;
  try {
    const data = encodeLines(receipt, 80);
    await sendRawToSystemPrinter("POS-80", data);
    assert.ok(fs.readFileSync(got).equals(data));
    assert.match(fs.readFileSync(`${got}.args`, "utf8"), /^-d POS-80 -o raw \S+easalpha-job-/);
    const job = fs.readFileSync(`${got}.args`, "utf8").trim().split(" ").at(-1)!;
    assert.equal(fs.existsSync(job), false);
    fs.writeFileSync(path.join(dir, "lp"), "#!/bin/sh\necho 'lp: The printer or class does not exist.' >&2\nexit 1\n", { mode: 0o755 });
    await assert.rejects(sendRawToSystemPrinter("Nope", data), /Raw print to Nope failed: lp: The printer or class does not exist/);
  } finally {
    process.env.PATH = oldPath;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("a system printer sends receipt commands by default, the driver page when chosen, and falls back to the page when RAW is refused", async () => {
  const saved = { ...transports };
  const calls: string[] = [];
  transports.raw = async (_n, data) => { calls.push(`raw:${data.subarray(-4).equals(CMD.partialCut)}`); };
  transports.driver = async () => { calls.push("driver"); };
  try {
    await printToPrinter({ id: "s", name: "POS", kind: "system", width: 80, systemName: "POS-80" }, receipt);
    await printToPrinter({ id: "s", name: "POS", kind: "system", width: 80, systemName: "POS-80", systemMode: "driver" }, receipt);
    transports.raw = async () => { throw new Error("The printer driver refused a RAW job"); };
    await printToPrinter({ id: "s", name: "POS", kind: "system", width: 80, systemName: "POS-80" }, receipt);
    assert.deepEqual(calls, ["raw:true", "driver", "driver"]);
    transports.driver = async () => { throw new Error("page failed"); };
    await assert.rejects(printToPrinter({ id: "s", name: "POS", kind: "system", width: 80, systemName: "POS-80" }, receipt), /refused a RAW job/);
  } finally {
    Object.assign(transports, saved);
  }
});

test("the driver page is exactly as long as the receipt, with room for the cutter, not one 'auto' page", () => {
  const html = linesToHtml(receipt, 80);
  assert.ok(!html.includes("mm auto"));
  assert.ok(html.includes(`${CUT_MARGIN_MM}mm`));
  // 1000 px of receipt is 265 mm (+1 mm rounding room); a tiny one is held at 50 mm, a huge one at 3 m.
  assert.deepEqual(pageSizeMicrons(80, 1000), { width: 80_000, height: 266_000 });
  assert.deepEqual(pageSizeMicrons(58, 10), { width: 58_000, height: 50_000 });
  assert.equal(pageSizeMicrons(80, 1e7).height, 3_000_000);
});

test("system printers save as receipt commands unless driver page is chosen", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ea-set-"));
  initSettings(dir);
  saveSettings({ ...loadSettings(), printers: [
    { id: "1", name: "A", kind: "system", width: 80, systemName: "POS" } as PrinterConfig,
    { id: "2", name: "B", kind: "system", width: 80, systemName: "POS", systemMode: "driver" },
    { id: "3", name: "C", kind: "system", width: 80, systemName: "POS", systemMode: "bogus" as never },
  ] });
  assert.deepEqual(loadSettings().printers.map((p) => p.systemMode), ["raw", "driver", "raw"]);
  fs.rmSync(dir, { recursive: true, force: true });
});

// Owner's report, 22 Dec 2026: with no printer added, the till must say so in words a cashier can act on.
test("with no printer added, a job says plainly that nothing printed and where to add one", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "easalpha-noprinter-"));
  initSettings(dir);
  saveSettings({ ...loadSettings(), printers: [] });
  const r = await print({ role: "kitchen", lines: [{ text: "1 x Chai" }, { cut: true }] });
  assert.deepEqual(r, { ok: false, error: NO_PRINTER_ERROR });
  assert.match(NO_PRINTER_ERROR, /^No printer has been added on this computer yet, so nothing printed\. Open the EasAlpha menu, choose Printers/);
  fs.rmSync(dir, { recursive: true, force: true });
});
