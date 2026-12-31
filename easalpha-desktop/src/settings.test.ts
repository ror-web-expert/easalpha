import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { initSettings, loadSettings, saveSettings } from "./settings";
import type { PrinterConfig } from "./types";

test("settings default, save and reload with printer sanitising", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "easalpha-settings-"));
  initSettings(dir);
  const d = loadSettings();
  assert.equal(d.webUrl, "https://easalpha.com");
  assert.equal(d.printServerPort, 9977);
  assert.deepEqual(d.printers, []);

  saveSettings({
    webUrl: "https://pos.example.pk/",
    printServerPort: 9000,
    printers: [
      { id: "a", name: " Counter ", kind: "network", host: "192.168.1.9", port: 0, width: 58, role: "receipt", barcode: "plain" },
      // A direct USB printer saved by a version before 0.7.0.
      { id: "b", name: "", kind: "usb", width: 80 as 80, vendorId: 1208, productId: 514 } as unknown as PrinterConfig,
      { id: "c", name: "Office", kind: "system", width: 99 as unknown as 80, role: "bogus" as unknown as "kitchen", barcode: "bogus" as unknown as "off", systemName: "HP" },
    ],
  });
  const s = loadSettings();
  assert.equal(s.webUrl, "https://pos.example.pk"); // trailing slash removed
  assert.equal(s.printServerPort, 9000);
  assert.equal(s.printers.length, 3);
  assert.equal(s.printers[0].name, "Counter");
  assert.equal(s.printers[0].port, 9100); // invalid port falls back to 9100
  assert.equal(s.printers[0].barcode, "plain");
  assert.equal(s.printers[1].name, "Printer");
  // It is kept, as a printer of this computer on the default queue, and marked so Printers can say what to do.
  assert.equal(s.printers[1].kind, "system");
  assert.equal(s.printers[1].systemName, "");
  assert.equal(s.printers[1].systemMode, "raw");
  assert.equal(s.printers[1].wasUsb, true);
  assert.equal("vendorId" in s.printers[1], false);
  // The mark stays over another save, and goes when the printer is saved again from the Printers window.
  assert.equal(saveSettings({ printServerPort: 9001 }).printers[1].wasUsb, true);
  const again = saveSettings({ printers: s.printers.map((p) => (p.id === "b" ? { id: "b", name: "Counter", kind: "system" as const, width: 80 as const, systemName: "POS-80" } : p)) });
  assert.equal(again.printers[1].wasUsb, undefined);
  assert.equal(again.printers[1].systemName, "POS-80");
  assert.equal(s.printers[1].barcode, "code128"); // default written out
  assert.equal(s.printers[2].width, 80); // unknown width -> 80
  assert.equal(s.printers[2].role, undefined); // unknown role dropped
  assert.equal(s.printers[2].barcode, "code128"); // unknown mode -> default
  assert.equal(s.printers[2].systemName, "HP");
  fs.rmSync(dir, { recursive: true, force: true });
});

test("updateUrl is kept only when it is an http(s) address", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "easalpha-settings-"));
  initSettings(dir);
  saveSettings({ updateUrl: "https://example.pk/desktop/" });
  assert.equal(loadSettings().updateUrl, "https://example.pk/desktop");
  saveSettings({ updateUrl: "not a url" });
  assert.equal(loadSettings().updateUrl, undefined);
});

test("touch terminal options: full screen and kiosk are kept only when true", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "easalpha-settings-"));
  initSettings(dir);
  assert.equal(loadSettings().fullScreen, undefined);
  assert.equal(loadSettings().kiosk, undefined);
  saveSettings({ fullScreen: true, kiosk: true });
  assert.equal(loadSettings().fullScreen, true);
  assert.equal(loadSettings().kiosk, true);
  saveSettings({ kiosk: false });
  assert.equal(loadSettings().kiosk, undefined);
  fs.writeFileSync(path.join(dir, "settings.json"), JSON.stringify({ fullScreen: "yes", kiosk: 1 }));
  assert.equal(loadSettings().fullScreen, undefined); // only a real true counts
  assert.equal(loadSettings().kiosk, undefined);
  fs.rmSync(dir, { recursive: true, force: true });
});
