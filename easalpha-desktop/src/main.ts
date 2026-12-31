import { app, BrowserWindow, dialog, ipcMain, Menu, powerSaveBlocker, screen, shell, type IpcMainInvokeEvent, type MenuItemConstructorOptions } from "electron";
import os from "node:os";
import path from "node:path";
import { backupDir, backupDone, backupInfo, backupPending, backupPut, backupSaveShift, initBackup, prune as pruneBackup } from "./backup";
import { getSettingsPath, initSettings, loadSettings, newId, saveSettings } from "./settings";
import { listPrinters, print, testPrint } from "./printers";
import { printServerStatus, restartPrintServer, startPrintServer } from "./printServer";
import { listSystemPrinters } from "./transports/system";
import { crashAction, isAppPage, isOwnFile, navigationVerdict, systemLine, windowTitle } from "./guard";
import { initLog, log, logFile } from "./log";
import type { PrintJob, PrinterConfig, Settings } from "./types";
import { checkForUpdatesInteractive, describeUpdateStatus, offerUpdateAtShiftClose, startUpdater, stopUpdater } from "./updater";

const VERSION: string = app.getVersion();
const UI_DIR = path.join(__dirname, "..", "ui");

let mainWindow: BrowserWindow | null = null;
let settingsWindow: BrowserWindow | null = null;
/** The business this till is paired to, as the till's page told us: shown in the window's title. */
let businessName = "";
/** Keeps the screen on while the till's window is open: a counter screen that went dark looked like a dead till. */
let awake: number | null = null;
let crashes: number[] = [];
const OFFLINE_FILE = path.join(UI_DIR, "offline.html");
const SETTINGS_FILE = path.join(UI_DIR, "settings.html");

// Touch screens: Chromium exposes touch events even when it does not detect the panel at launch (some all-in-one
// terminals register late), so the till's swipe and tap handling works on every touch POS.
app.commandLine.appendSwitch("touch-events", "enabled");

// One running copy per machine: the print server owns a port and the till is one screen.
if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on("second-instance", () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });
}

// Every launch opens /setup: a machine that is already set up is forwarded to its own screen (till, kitchen display,
// token screen...), a new machine asks the owner or manager to sign in once and choose what it is.
function appUrl(): string {
  return loadSettings().webUrl + "/setup";
}

// Reload keeps the screen that is open: Orders stays Orders, Home stays Home (0.6.2; it used to open /setup, which sent
// the till to its menu). Only the offline page or a page outside the web app starts again from /setup.
function reloadScreen(win: Pick<BrowserWindow, "loadURL" | "webContents"> | null): void {
  if (!win) return;
  const url = win.webContents.getURL();
  if (isAppPage(url, loadSettings().webUrl)) win.webContents.reload();
  else void win.loadURL(appUrl());
}

function setupAgainUrl(): string {
  return loadSettings().webUrl + "/setup?again=1";
}

function offlinePageUrl(): string {
  const params = new URLSearchParams({ url: appUrl() });
  return "file://" + OFFLINE_FILE + "?" + params.toString();
}

function createMainWindow(): void {
  // Many touch POS terminals are 1024 x 768. The window fits the screen it opens on and may shrink to 800 x 600; the
  // till lays itself out for the width it gets. Smaller screens open maximized.
  const work = screen.getPrimaryDisplay().workAreaSize;
  const s = loadSettings();
  mainWindow = new BrowserWindow({
    width: Math.min(1366, work.width),
    height: Math.min(800, work.height),
    minWidth: Math.min(800, work.width),
    minHeight: Math.min(600, work.height),
    // Only a true value is passed: an explicit "fullscreen: false" stops a macOS window from ever going full screen.
    ...(s.kiosk ? { kiosk: true } : s.fullScreen ? { fullscreen: true } : {}),
    title: windowTitle(businessName),
    // Windows and Linux: the EasAlpha / View menu takes a row of a small counter screen, so it is hidden until Alt is
    // pressed. Its shortcuts (Ctrl+R, F11, Ctrl+Shift+P) work either way. macOS keeps its menu in the top bar.
    autoHideMenuBar: true,
    backgroundColor: "#ffffff",
    icon: path.join(__dirname, "..", "build", "icon.png"),
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      spellcheck: false,
    },
  });

  // Show the plain offline page only when the first load fails; after that the
  // web app's own offline queue takes over and we keep whatever is on screen.
  if (work.width < 1366 || work.height < 800) mainWindow.maximize();
  let loadedOnce = false;
  mainWindow.webContents.on("did-finish-load", () => {
    // A two-finger pinch never zooms the till (View > Zoom in still scales it on purpose for small screens).
    void mainWindow?.webContents.setVisualZoomLevelLimits(1, 1);
    const url = mainWindow?.webContents.getURL() ?? "";
    if (!url.startsWith("file://")) loadedOnce = true;
  });
  mainWindow.webContents.on("did-fail-load", (_e, code, _desc, validatedUrl, isMainFrame) => {
    if (!isMainFrame || code === -3 /* aborted */) return;
    if (!loadedOnce || validatedUrl === appUrl()) {
      void mainWindow?.loadURL(offlinePageUrl());
    }
  });

  // Keep the till inside the POS; open any other web site in the computer's browser. The address is compared as a
  // whole origin: "https://easalpha.com.evil.test" is not "https://easalpha.com" (it passed before 0.7.0).
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    const verdict = navigationVerdict(url, loadSettings().webUrl, OFFLINE_FILE);
    if (verdict === "stay") return { action: "allow" };
    if (verdict === "browser") void shell.openExternal(url);
    return { action: "deny" };
  });
  // The window itself never leaves the web app either, by a link or by a redirect: a page of another site in this
  // window would sit one call away from the printers and the backup file (the calls are refused too, see fromTill).
  const keepInside = (e: { preventDefault(): void }, url: string): void => {
    const verdict = navigationVerdict(url, loadSettings().webUrl, OFFLINE_FILE);
    if (verdict === "stay") return;
    e.preventDefault();
    log("warn", `kept the till's window from opening ${url.slice(0, 200)}`);
    if (verdict === "browser") void shell.openExternal(url);
  };
  mainWindow.webContents.on("will-navigate", keepInside);
  mainWindow.webContents.on("will-redirect", keepInside);

  // The title stays "<business> - EasAlpha POS" whatever page is open (a page's own title used to replace it).
  mainWindow.on("page-title-updated", (e) => {
    e.preventDefault();
    mainWindow?.setTitle(windowTitle(businessName));
  });

  // The till's screen crashed or was killed (out of memory, a graphics driver): open it again. Sales already made are
  // in the till's storage and the backup file. If it keeps crashing, stop and ask.
  mainWindow.webContents.on("render-process-gone", (_e, details) => {
    if (details.reason === "clean-exit") return;
    log("error", `the till's screen stopped (${details.reason}, exit code ${details.exitCode})`);
    const next = crashAction(crashes, Date.now());
    crashes = next.times;
    if (next.action === "reload") {
      reloadScreen(mainWindow);
      return;
    }
    crashes = [];
    void dialog
      .showMessageBox({
        type: "warning",
        title: "EasAlpha POS",
        message: "The till's screen keeps stopping",
        detail: `It was opened again ${next.times.length - 1} times in a minute and stopped each time. Sales already saved are kept. Open it once more, or close the app and restart the computer. If it goes on, send this file to support:\n${logFile()}`,
        buttons: ["Open it again", "Close the app"],
        defaultId: 0,
        cancelId: 0,
      })
      .then((r) => {
        if (r.response === 1) app.quit();
        else reloadScreen(mainWindow);
      });
  });
  let askingHang = false;
  mainWindow.on("unresponsive", () => {
    log("warn", "the till's screen is not answering");
    if (askingHang) return;
    askingHang = true;
    void dialog
      .showMessageBox({
        type: "warning",
        title: "EasAlpha POS",
        message: "The till's screen is not answering",
        detail: "Wait a little, or open the screen again. Sales already saved are kept.",
        buttons: ["Wait", "Open it again"],
        defaultId: 0,
        cancelId: 0,
      })
      .then((r) => {
        askingHang = false;
        if (r.response === 1) reloadScreen(mainWindow);
      });
  });

  try {
    if (awake === null) awake = powerSaveBlocker.start("prevent-display-sleep");
  } catch (e) {
    log("warn", "could not keep the screen awake:", e);
  }

  mainWindow.on("closed", () => {
    mainWindow = null;
    try {
      if (awake !== null) powerSaveBlocker.stop(awake);
    } catch {
      /* already stopped */
    }
    awake = null;
  });

  // The Full screen tick follows the window, whether F11, kiosk mode or the macOS green button changed it.
  mainWindow.on("enter-full-screen", syncFullScreenItem);
  mainWindow.on("leave-full-screen", syncFullScreenItem);
  syncFullScreenItem();

  void mainWindow.loadURL(appUrl());
}

function syncFullScreenItem(): void {
  const item = Menu.getApplicationMenu()?.getMenuItemById("fullScreen");
  if (item && mainWindow) item.checked = mainWindow.isFullScreen();
}

function setUpDeviceAgain(): void {
  void dialog
    .showMessageBox({
      type: "question",
      title: "Set up this device again",
      message: "Change what this machine is?",
      detail: "An owner or manager signs in and chooses the role again (till, kitchen display, token screen...). The current pairing is replaced.",
      buttons: ["Continue", "Cancel"],
      defaultId: 0,
      cancelId: 1,
    })
    .then((r) => {
      if (r.response === 0) void mainWindow?.loadURL(setupAgainUrl());
    });
}

function openPrinterSettings(): void {
  if (settingsWindow) {
    settingsWindow.focus();
    return;
  }
  settingsWindow = new BrowserWindow({
    width: 760,
    height: 640,
    minWidth: 640,
    minHeight: 480,
    title: "Printers - EasAlpha POS",
    parent: mainWindow ?? undefined,
    autoHideMenuBar: true,
    backgroundColor: "#ffffff",
    webPreferences: {
      preload: path.join(__dirname, "settingsPreload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });
  settingsWindow.on("closed", () => {
    settingsWindow = null;
  });
  void settingsWindow.loadFile(SETTINGS_FILE);
}

function showPrintServerStatus(): void {
  const s = printServerStatus();
  const detail = s.running
    ? `Running.\n\nTablets print through:\nhttp://${s.host}:${s.port}/print\n\nIn the admin panel, Settings, Print Server: address ${s.host}, port ${s.port}, token ${s.token ?? ""}.`
    : `Not running.\n\n${s.error ?? "Unknown error"}\n\nChange the port in Printers and the server restarts.`;
  void dialog.showMessageBox({
    type: s.running ? "info" : "warning",
    title: "Print server",
    message: "Print server status",
    detail,
    buttons: ["OK"],
  });
}

function showAbout(): void {
  void dialog.showMessageBox({
    type: "info",
    title: "About EasAlpha POS",
    message: `EasAlpha POS ${VERSION}`,
    detail: `Desktop shell for the EasAlpha web POS.\n\nThis computer: ${systemLine(process.platform, os.release(), process.arch, process.env)}\nWeb app: ${loadSettings().webUrl}\nSettings file: ${getSettingsPath()}\nLog file: ${logFile()}\nUpdates: ${describeUpdateStatus()}\nElectron ${process.versions.electron}, Chromium ${process.versions.chrome}`,
    buttons: ["OK"],
  });
}

function buildMenu(): void {
  const template: MenuItemConstructorOptions[] = [
    {
      label: "EasAlpha",
      submenu: [
        { label: "Reload", accelerator: "CmdOrCtrl+R", click: () => reloadScreen(mainWindow) },
        {
          id: "fullScreen",
          label: "Full screen",
          accelerator: "F11",
          type: "checkbox",
          checked: mainWindow?.isFullScreen() ?? false,
          // Toggle from the window itself: the tick can be stale when the window opened full screen or in kiosk mode.
          click: () => {
            mainWindow?.setFullScreen(!mainWindow.isFullScreen());
            syncFullScreenItem();
          },
        },
        {
          label: "Open full screen at launch",
          type: "checkbox",
          checked: !!loadSettings().fullScreen,
          click: (item) => { saveSettings({ fullScreen: item.checked }); },
        },
        {
          label: "Kiosk mode (touch terminal)",
          accelerator: "CmdOrCtrl+Shift+K",
          type: "checkbox",
          checked: !!loadSettings().kiosk,
          click: (item) => {
            saveSettings({ kiosk: item.checked });
            mainWindow?.setKiosk(item.checked);
            syncFullScreenItem();
          },
        },
        { type: "separator" },
        { label: "Printers", accelerator: "CmdOrCtrl+Shift+P", click: openPrinterSettings },
        { label: "Print server status", click: showPrintServerStatus },
        { label: "Backup folder", click: () => void shell.openPath(backupDir()) },
        { type: "separator" },
        { label: "Set up this device again...", click: setUpDeviceAgain },
        { label: "Check for updates...", click: () => void checkForUpdatesInteractive() },
        { label: "About", click: showAbout },
        { type: "separator" },
        { role: "quit", label: "Quit" },
      ],
    },
    {
      label: "View",
      submenu: [
        { role: "zoomIn", label: "Zoom in" },
        { role: "zoomOut", label: "Zoom out" },
        { role: "resetZoom", label: "Reset zoom" },
        // Developer tools only in a development run: a cashier on a packaged till has no business in them.
        ...(app.isPackaged ? [] : [{ type: "separator" } as MenuItemConstructorOptions, { role: "toggleDevTools", label: "Developer tools" } as MenuItemConstructorOptions]),
      ],
    },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

/** The page that made a bridge call: the top page of the till's window, on the web app's own origin. */
function fromTill(e: IpcMainInvokeEvent): boolean {
  if (!mainWindow || e.sender !== mainWindow.webContents) return false;
  const frame = e.senderFrame;
  // Only the window's top page: a frame of another site inside a page of the web app gets nothing.
  if (!frame || frame.parent) return false;
  return isAppPage(frame.url, loadSettings().webUrl);
}

function fromSettingsWindow(e: IpcMainInvokeEvent): boolean {
  return !!settingsWindow && e.sender === settingsWindow.webContents && isOwnFile(e.senderFrame?.url, SETTINGS_FILE);
}

function refuse(name: string, e: IpcMainInvokeEvent): never {
  log("warn", `refused ${name} from ${String(e.senderFrame?.url ?? "an unknown page").slice(0, 200)}`);
  throw new Error("This page may not use the EasAlpha desktop app.");
}

function registerIpc(): void {
  // Contract used by window.easalphaDesktop. Every call is answered only for a page of the web app in the till's own
  // window (fromTill): the bridge is on whatever the window shows, and before 0.7.0 any page that got into the window
  // could print, open the drawer and read the backup of unsent sales.
  const till = <A extends unknown[], R>(name: string, fn: (...args: A) => R) =>
    ipcMain.handle(name, (e, ...args) => {
      if (!fromTill(e)) return refuse(name, e);
      return fn(...(args as A));
    });
  till("easalpha:listPrinters", () => listPrinters());
  till("easalpha:print", (job: PrintJob) => print(job));
  till("easalpha:openPrinterSettings", () => openPrinterSettings());
  till("easalpha:backupPut", (rec: unknown) => backupPut(rec));
  till("easalpha:backupDone", (ids: unknown) => backupDone(ids));
  till("easalpha:backupPending", (businessId: unknown) => backupPending(businessId));
  till("easalpha:backupSaveShift", (doc: unknown) => backupSaveShift(doc));
  till("easalpha:backupInfo", () => backupInfo());
  till("easalpha:openBackupFolder", () => { void shell.openPath(backupDir()); });
  // The till's own name for the window's title ("Sky Cafe - EasAlpha POS").
  till("easalpha:setBusinessName", (name: unknown) => {
    businessName = typeof name === "string" ? name : "";
    mainWindow?.setTitle(windowTitle(businessName));
  });
  // A shift was just closed: the quiet moment to restart into a downloaded update. Asked a few seconds later, after
  // the till has shown the closed shift and sent its report to the printer.
  till("easalpha:shiftClosed", () => {
    setTimeout(() => { try { offerUpdateAtShiftClose(); } catch (e) { log("warn", "update prompt failed:", e); } }, 4000).unref?.();
    return true;
  });
  // Read by the till and by the Printers window.
  ipcMain.handle("easalpha:printServer", (e) => (fromTill(e) || fromSettingsWindow(e) ? printServerStatus() : refuse("easalpha:printServer", e)));

  // Printers window: answered only for that window's own page.
  const own = <A extends unknown[], R>(name: string, fn: (...args: A) => R) =>
    ipcMain.handle(name, (e, ...args) => {
      if (!fromSettingsWindow(e)) return refuse(name, e);
      return fn(...(args as A));
    });
  own("settings:load", () => ({ ...loadSettings(), version: VERSION }));
  own("settings:save", async (next: Partial<Settings>) => {
    const before = loadSettings();
    const saved = saveSettings(next);
    if (saved.printServerPort !== before.printServerPort) await restartPrintServer(saved.printServerPort, VERSION, () => loadSettings().printServerToken ?? "");
    if (saved.webUrl !== before.webUrl) void mainWindow?.loadURL(appUrl());
    return saved;
  });
  own("settings:savePrinter", (printer: Partial<PrinterConfig>) => {
    const s = loadSettings();
    const id = printer.id || newId();
    const next = { ...printer, id } as PrinterConfig;
    const idx = s.printers.findIndex((p) => p.id === id);
    if (idx === -1) s.printers.push(next);
    else s.printers[idx] = next;
    return saveSettings({ printers: s.printers });
  });
  own("settings:removePrinter", (id: string) => {
    const s = loadSettings();
    return saveSettings({ printers: s.printers.filter((p) => p.id !== id) });
  });
  own("settings:testPrint", (id: string) => testPrint(id));
  own("settings:systemPrinters", async () => {
    try {
      return await listSystemPrinters();
    } catch {
      return [];
    }
  });
  own("settings:newId", () => newId());
}

app.whenReady().then(async () => {
  initLog(app.getPath("userData"));
  log("info", `EasAlpha POS ${VERSION} started on ${systemLine(process.platform, os.release(), process.arch, process.env)}`);
  initSettings(app.getPath("userData"));
  for (const p of loadSettings().printers) if (p.wasUsb) log("warn", `printer "${p.name}" was a direct USB printer: it now prints through this computer's default printer until its own is picked in Printers`);
  // The till's unsent sales and closed shifts, copied to this computer's disk and kept a week (backup.ts).
  initBackup(app.getPath("userData"));
  setInterval(() => { try { pruneBackup(); } catch {} }, 6 * 60 * 60 * 1000).unref();
  process.env.EASALPHA_DESKTOP_VERSION = VERSION;
  registerIpc();
  buildMenu();
  createMainWindow();
  await startPrintServer(loadSettings().printServerPort, VERSION, () => loadSettings().printServerToken ?? "");
  startUpdater({ updateUrl: loadSettings().updateUrl, webUrl: () => loadSettings().webUrl });
});

// Written to the log, so "the till just closed" has an answer. The app goes on as before.
if (app.isPackaged) {
  process.on("uncaughtException", (e) => { log("error", "uncaught:", e); });
  process.on("unhandledRejection", (e) => { log("error", "unhandled:", e); });
}

app.on("window-all-closed", () => {
  stopUpdater();
  app.quit();
});

app.on("activate", () => {
  if (BrowserWindow.getAllWindows().length === 0) createMainWindow();
});
