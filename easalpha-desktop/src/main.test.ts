import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

// main.ts runs inside Electron. These tests load it in plain Node with small stand-ins for the Electron API, the print
// server and the updater, then drive the window and the menu the way a cashier would.

type Item = { id?: string; label?: string; type?: string; checked?: boolean; click?: (item: Item) => void; submenu?: Item[] };
type FakeMenu = { items: Item[]; getMenuItemById(id: string): Item | null };

class FakeWindow {
  static last: FakeWindow | null = null;
  fullScreen: boolean;
  fullScreenable: boolean;
  kiosk: boolean;
  handlers: Record<string, Array<() => void>> = {};
  // The page on screen, what was loaded into the window and how often it was reloaded in place.
  url = "";
  loads: string[] = [];
  reloads = 0;
  // What main.ts listens for on the page, and what it answers when the page opens a new window.
  pageHandlers: Record<string, (...args: unknown[]) => void> = {};
  openHandler: ((d: { url: string }) => { action: string }) | null = null;
  title = "";
  webContents = {
    on: (event: string, fn: (...args: unknown[]) => void) => { this.pageHandlers[event] = fn; },
    setWindowOpenHandler: (fn: (d: { url: string }) => { action: string }) => { this.openHandler = fn; },
    getURL: () => this.url,
    setVisualZoomLevelLimits: async () => {},
    reload: () => { this.reloads++; },
  };

  constructor(public options: Record<string, unknown>) {
    // As on macOS: an explicit "fullscreen: false" makes the window unable to go full screen.
    this.fullScreenable = options.fullscreen !== false;
    this.kiosk = options.kiosk === true;
    // Electron enters full screen while it builds the window, before main.ts can listen for the event.
    this.fullScreen = options.fullscreen === true || this.kiosk;
    FakeWindow.last = this;
  }

  on(event: string, fn: () => void): this {
    (this.handlers[event] ??= []).push(fn);
    return this;
  }

  isFullScreen(): boolean {
    return this.fullScreen;
  }

  setFullScreen(on: boolean): void {
    if (on === this.fullScreen || !this.fullScreenable) return;
    this.fullScreen = on;
    for (const fn of this.handlers[on ? "enter-full-screen" : "leave-full-screen"] ?? []) fn();
  }

  setKiosk(on: boolean): void {
    this.kiosk = on;
    this.setFullScreen(on);
  }

  maximize(): void {}

  setTitle(t: string): void {
    this.title = t;
  }

  loadURL(url: string): Promise<void> {
    this.loads.push(url);
    this.url = url;
    return Promise.resolve();
  }
}

let appMenu: FakeMenu | null = null;
// The bridge calls main.ts answers, by name, and what it sent to the computer's browser.
let ipc: Record<string, (e: unknown, ...args: unknown[]) => unknown> = {};
let opened: string[] = [];

function find(items: Item[], match: (i: Item) => boolean): Item | null {
  for (const i of items) {
    if (match(i)) return i;
    const inner = i.submenu ? find(i.submenu, match) : null;
    if (inner) return inner;
  }
  return null;
}

function menuItem(label: string): Item {
  const item = appMenu && find(appMenu.items, (i) => i.label === label);
  assert.ok(item, `menu item ${label}`);
  return item;
}

// Electron flips a checkbox's tick before it calls the click handler.
function click(label: string): void {
  const item = menuItem(label);
  if (item.type === "checkbox") item.checked = !item.checked;
  item.click?.(item);
}

function stub(request: string, exports: unknown): void {
  const file = require.resolve(request);
  require.cache[file] = { id: file, filename: file, loaded: true, exports } as unknown as NodeModule;
}

async function launch(saved: Record<string, unknown>): Promise<{ win: FakeWindow; dir: string }> {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "easalpha-main-"));
  fs.writeFileSync(path.join(dir, "settings.json"), JSON.stringify(saved));
  appMenu = null;
  ipc = {};
  opened = [];
  FakeWindow.last = null;
  stub("electron", {
    app: {
      commandLine: { appendSwitch() {} },
      requestSingleInstanceLock: () => true,
      on() {},
      quit() {},
      getVersion: () => "0.0.0",
      getPath: () => dir,
      whenReady: () => Promise.resolve(),
    },
    BrowserWindow: Object.assign(FakeWindow, { getAllWindows: () => [] }),
    Menu: {
      buildFromTemplate: (items: Item[]): FakeMenu => ({ items, getMenuItemById: (id) => find(items, (i) => i.id === id) }),
      setApplicationMenu: (m: FakeMenu) => {
        appMenu = m;
      },
      getApplicationMenu: () => appMenu,
    },
    screen: { getPrimaryDisplay: () => ({ workAreaSize: { width: 1366, height: 800 } }) },
    ipcMain: { handle(name: string, fn: (e: unknown, ...args: unknown[]) => unknown) { ipc[name] = fn; } },
    dialog: {},
    shell: { openExternal: async (url: string) => { opened.push(url); }, openPath: async () => "" },
    powerSaveBlocker: { start: () => 1, stop() {} },
  });
  stub("./printServer", { startPrintServer: async () => {}, restartPrintServer: async () => {}, printServerStatus: () => ({ running: false }) });
  stub("./updater", { startUpdater() {}, stopUpdater() {}, checkForUpdatesInteractive: async () => {}, describeUpdateStatus: () => "", offerUpdateAtShiftClose: () => false });
  delete require.cache[require.resolve("./main")];
  require("./main");
  await new Promise((resolve) => setImmediate(resolve)); // app.whenReady() has run
  assert.ok(FakeWindow.last, "main window opened");
  return { win: FakeWindow.last, dir };
}

test("window options carry full screen and kiosk only when they are on", async () => {
  const plain = await launch({});
  assert.equal("fullscreen" in plain.win.options, false);
  assert.equal("kiosk" in plain.win.options, false);

  const full = await launch({ fullScreen: true });
  assert.equal(full.win.options.fullscreen, true);
  assert.equal("kiosk" in full.win.options, false);

  const kiosk = await launch({ fullScreen: true, kiosk: true });
  assert.equal(kiosk.win.options.kiosk, true);
  assert.equal("fullscreen" in kiosk.win.options, false);
  for (const d of [plain.dir, full.dir, kiosk.dir]) fs.rmSync(d, { recursive: true, force: true });
});

test("F11 goes full screen from default settings and back", async () => {
  const { win, dir } = await launch({});
  assert.equal(menuItem("Full screen").checked, false);
  click("Full screen");
  assert.equal(win.isFullScreen(), true);
  assert.equal(menuItem("Full screen").checked, true);
  click("Full screen");
  assert.equal(win.isFullScreen(), false);
  assert.equal(menuItem("Full screen").checked, false);
  fs.rmSync(dir, { recursive: true, force: true });
});

test("a window that opened full screen shows the tick and leaves on the first F11", async () => {
  const { win, dir } = await launch({ fullScreen: true });
  assert.equal(win.isFullScreen(), true);
  assert.equal(menuItem("Full screen").checked, true);
  click("Full screen");
  assert.equal(win.isFullScreen(), false);
  assert.equal(menuItem("Full screen").checked, false);
  // Full screen changed outside the menu (the macOS green button, Esc) still moves the tick.
  win.setFullScreen(true);
  assert.equal(menuItem("Full screen").checked, true);
  fs.rmSync(dir, { recursive: true, force: true });
});

test("kiosk mode on and off keeps the Full screen tick in sync", async () => {
  const { win, dir } = await launch({});
  click("Kiosk mode (touch terminal)");
  assert.equal(win.kiosk, true);
  assert.equal(win.isFullScreen(), true);
  assert.equal(menuItem("Full screen").checked, true);
  assert.equal(JSON.parse(fs.readFileSync(path.join(dir, "settings.json"), "utf8")).kiosk, true);
  click("Kiosk mode (touch terminal)");
  assert.equal(win.isFullScreen(), false);
  assert.equal(menuItem("Full screen").checked, false);
  fs.rmSync(dir, { recursive: true, force: true });
});

test("a kiosk window opens with the Full screen tick on", async () => {
  const { win, dir } = await launch({ kiosk: true });
  assert.equal(win.isFullScreen(), true);
  assert.equal(menuItem("Full screen").checked, true);
  fs.rmSync(dir, { recursive: true, force: true });
});

test("Reload keeps the open page; off the web app it starts again from /setup", async () => {
  const { win, dir } = await launch({ webUrl: "https://pos.example.com" });
  assert.deepEqual(win.loads, ["https://pos.example.com/setup"], "a launch opens /setup");

  // The owner's report (22 Dec 2026): Reload on Orders or Home went to the menu. It now reloads the page in place.
  win.url = "https://pos.example.com/pos/orders?show=unpaid";
  click("Reload");
  assert.equal(win.reloads, 1);
  assert.equal(win.loads.length, 1, "no new address loaded");

  // The offline page, or a site that only starts with the same letters, is not the web app: start again from /setup.
  for (const elsewhere of ["file:///opt/EasAlpha/ui/offline.html?url=x", "https://pos.example.com.evil.test/pos"]) {
    win.url = elsewhere;
    click("Reload");
    assert.equal(win.loads.at(-1), "https://pos.example.com/setup");
  }
  assert.equal(win.reloads, 1);
  fs.rmSync(dir, { recursive: true, force: true });
});

test("the bridge answers only the web app's own page in the till's window", async () => {
  const { win, dir } = await launch({ webUrl: "https://pos.example.com", printers: [{ id: "a", name: "Counter", kind: "network", host: "10.0.0.9", width: 80 }] });
  const from = (url: string, parent: unknown = null, sender: unknown = win.webContents) => ({ sender, senderFrame: { url, parent } });
  const calls = ["easalpha:listPrinters", "easalpha:print", "easalpha:openPrinterSettings", "easalpha:printServer", "easalpha:backupPut", "easalpha:backupDone", "easalpha:backupPending", "easalpha:backupSaveShift", "easalpha:backupInfo", "easalpha:openBackupFolder", "easalpha:setBusinessName", "easalpha:shiftClosed"];
  for (const name of calls) assert.equal(typeof ipc[name], "function", name);

  const printers = ipc["easalpha:listPrinters"](from("https://pos.example.com/pos")) as { name: string }[];
  assert.equal(printers[0].name, "Counter");

  // A look-alike site, the plain-http site, a frame inside a page of the web app, the offline page, another window.
  const strangers = [
    from("https://pos.example.com.evil.test/pos"),
    from("http://pos.example.com/pos"),
    from("https://pos.example.com/pos", { url: "https://pos.example.com/" }),
    from("file:///opt/EasAlpha/ui/offline.html?url=x"),
    from("https://pos.example.com/pos", null, {}),
    { sender: win.webContents, senderFrame: null },
  ];
  for (const name of calls) for (const e of strangers) assert.throws(() => ipc[name](e, {}), /may not use the EasAlpha desktop app/, `${name} from ${JSON.stringify(e.senderFrame)}`);

  // The Printers window's own calls are not for the till's page, whatever its address.
  for (const name of ["settings:load", "settings:save", "settings:savePrinter", "settings:removePrinter", "settings:testPrint", "settings:systemPrinters", "settings:newId"]) {
    assert.throws(() => ipc[name](from("https://pos.example.com/pos"), {}), /may not use/, name);
  }
  const log = fs.readFileSync(path.join(dir, "logs", "app.log"), "utf8");
  assert.match(log, /refused easalpha:print from https:\/\/pos\.example\.com\.evil\.test\/pos/);
  fs.rmSync(dir, { recursive: true, force: true });
});

test("the till's window never leaves the web app, and its title names the business", async () => {
  const { win, dir } = await launch({ webUrl: "https://pos.example.com" });
  assert.equal(win.options.autoHideMenuBar, true, "the menu row is hidden until Alt");
  assert.equal(win.options.title, "EasAlpha POS");

  const go = (event: string, url: string): boolean => {
    let stopped = false;
    win.pageHandlers[event]({ preventDefault: () => { stopped = true; } }, url);
    return stopped;
  };
  for (const event of ["will-navigate", "will-redirect"]) {
    assert.equal(go(event, "https://pos.example.com/pos/orders"), false, "a page of the web app opens");
    assert.equal(go(event, "https://pos.example.com.evil.test/pos"), true, "a look-alike site does not");
    assert.equal(go(event, "file:///etc/passwd"), true);
  }
  // The other site was handed to the computer's browser; the file went nowhere.
  assert.deepEqual(opened, ["https://pos.example.com.evil.test/pos", "https://pos.example.com.evil.test/pos"]);
  assert.deepEqual(win.openHandler?.({ url: "https://pos.example.com/receipt/1" }), { action: "allow" });
  assert.deepEqual(win.openHandler?.({ url: "https://pos.example.com.evil.test/x" }), { action: "deny" });

  // The till says whose it is; a page's own title no longer replaces the window's.
  ipc["easalpha:setBusinessName"]({ sender: win.webContents, senderFrame: { url: "https://pos.example.com/pos", parent: null } }, "Sky Cafe");
  assert.equal(win.title, "Sky Cafe - EasAlpha POS");
  let kept = false;
  for (const fn of win.handlers["page-title-updated"] ?? []) (fn as unknown as (e: { preventDefault(): void }) => void)({ preventDefault: () => { kept = true; } });
  assert.equal(kept, true);
  assert.equal(win.title, "Sky Cafe - EasAlpha POS");
  fs.rmSync(dir, { recursive: true, force: true });
});
