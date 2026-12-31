// Self-update from the release feed. electron-builder writes the feed address into the installed app
// (app-update.yml, from "publish" in package.json or the CI override); settings.json "updateUrl" overrides it for
// self-hosted customers.
//
// Windows and the Linux AppImage ("auto"): the new version downloads in the background and installs when the app
// quits, so a shift is never interrupted. The cashier is asked once when it is ready, and again when a shift is closed
// ("Update now?"), the quiet moment to restart.
// macOS and the Linux .deb ("manual"): the app cannot install an update itself (macOS wants a signed app, a .deb
// belongs to the package manager). It only reads the feed's version and says "A new version is ready, download it",
// when the app starts, when a shift is closed and from the menu. Before 0.7.0 a Mac downloaded the update and failed.
import fs from "node:fs";
import path from "node:path";
import { app, dialog, shell } from "electron";
import { autoUpdater, type UpdateInfo } from "electron-updater";
import { log } from "./log";
import { downloadPageUrl, feedFile, isNewer, noticeFor, parseFeedUrl, parseFeedVersion, updateMode, type UpdateMode } from "./updateCheck";

export type UpdateState = "idle" | "checking" | "available" | "downloaded" | "manual" | "up-to-date" | "unsupported" | "error";
export type UpdateStatus = { state: UpdateState; version?: string; error?: string; checkedAt?: string };

const CHECK_EVERY_MS = 4 * 60 * 60 * 1000;
let status: UpdateStatus = { state: "idle" };
let mode: UpdateMode = "none";
let prompted = false;
let asking = false;
let timer: NodeJS.Timeout | null = null;
let feedUrl = "";
let webUrl = () => "https://easalpha.com";

export function updaterStatus(): UpdateStatus {
  return status;
}

export function describeUpdateStatus(s: UpdateStatus = status): string {
  switch (s.state) {
    case "checking": return "Checking for updates...";
    case "available": return `Downloading version ${s.version ?? ""}...`;
    case "downloaded": return `Version ${s.version ?? ""} is downloaded and installs when the app restarts.`;
    case "manual": return `Version ${s.version ?? ""} is ready. This computer does not update by itself: download it from the Download page and install it.`;
    case "up-to-date": return `Up to date (checked ${s.checkedAt ?? ""}).`;
    case "unsupported": return "Updates are not automatic for this build; install the new version by hand.";
    case "error": return `Update check failed: ${s.error ?? "unknown error"}`;
    default: return "Not checked yet.";
  }
}

/** Asks to restart into the downloaded version. `atShiftClose` words it for the end of a shift. */
function askRestart(version: string, atShiftClose: boolean): void {
  if (asking) return;
  asking = true;
  void dialog
    .showMessageBox({
      type: "info",
      title: "EasAlpha POS update",
      message: atShiftClose ? `Update now? EasAlpha POS ${version} is ready` : `EasAlpha POS ${version} is ready`,
      detail: atShiftClose
        ? "The shift is closed, so this is a good time. The app closes, installs the new version and opens again in about a minute. Choose Later to do it when the app is next closed."
        : "It installs the next time the app is closed. Restart now, or keep working: you are asked again when the shift is closed.",
      buttons: [atShiftClose ? "Update now" : "Restart now", "Later"],
      defaultId: atShiftClose ? 0 : 1,
      cancelId: 1,
    })
    .then((r) => {
      asking = false;
      if (r.response === 0) {
        log("info", `update: restarting into ${version}`);
        autoUpdater.quitAndInstall();
      }
    })
    .catch(() => { asking = false; });
}

/** macOS and .deb: the new version has to be downloaded and installed by a person. */
function askDownload(version: string): void {
  if (asking) return;
  asking = true;
  void dialog
    .showMessageBox({
      type: "info",
      title: "EasAlpha POS update",
      message: `A new version is ready: EasAlpha POS ${version}`,
      detail: process.platform === "darwin"
        ? "This Mac does not update the app by itself. Download the new version, open it and drag EasAlpha POS over the old one in Applications. Your printers and settings stay."
        : "This computer does not update the app by itself. Download the new .deb file and open it to install it over the old one. Your printers and settings stay.",
      buttons: ["Open the download page", "Later"],
      defaultId: 0,
      cancelId: 1,
    })
    .then((r) => {
      asking = false;
      if (r.response === 0) void shell.openExternal(downloadPageUrl(webUrl()));
    })
    .catch(() => { asking = false; });
}

/** The feed folder: the owner's own (settings.json), else the one built into the installed app. */
function builtInFeed(): string {
  try {
    return parseFeedUrl(fs.readFileSync(path.join(process.resourcesPath, "app-update.yml"), "utf8")) ?? "";
  } catch {
    return "";
  }
}

async function checkManual(): Promise<UpdateStatus> {
  if (!feedUrl) return (status = { state: "unsupported", error: "no update address" });
  try {
    const res = await fetch(`${feedUrl}/${feedFile(process.platform)}`, { cache: "no-store", signal: AbortSignal.timeout(20_000) });
    if (!res.ok) throw new Error(`the update address answered ${res.status}`);
    const latest = parseFeedVersion(await res.text());
    if (!latest) throw new Error("the update address did not name a version");
    status = isNewer(latest, app.getVersion()) ? { state: "manual", version: latest } : { state: "up-to-date", checkedAt: new Date().toLocaleString() };
  } catch (e) {
    status = { state: "error", error: String((e as Error)?.message ?? e).slice(0, 200) };
    log("warn", "update check failed:", status.error);
  }
  return status;
}

export function startUpdater(opts: { updateUrl?: string; webUrl?: () => string }): void {
  if (opts.webUrl) webUrl = opts.webUrl;
  mode = updateMode(process.platform, process.env, app.isPackaged);
  if (mode === "none") {
    status = { state: "unsupported", error: "development run" };
    return;
  }
  if (mode === "manual") {
    feedUrl = (opts.updateUrl || builtInFeed()).replace(/\/+$/, "");
    // Said once, a little after the app opens (before the day's selling), then only at shift close and from the menu.
    setTimeout(() => void checkManual().then((s) => { if (noticeFor(s.state, mode) === "download" && !prompted) { prompted = true; askDownload(s.version ?? ""); } }), 20_000);
    timer = setInterval(() => void checkManual(), CHECK_EVERY_MS);
    return;
  }
  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = true;
  autoUpdater.logger = null;
  if (opts.updateUrl) autoUpdater.setFeedURL({ provider: "generic", url: opts.updateUrl });
  autoUpdater.on("checking-for-update", () => { status = { state: "checking" }; });
  autoUpdater.on("update-available", (info) => { status = { state: "available", version: info.version }; });
  autoUpdater.on("update-not-available", () => { status = { state: "up-to-date", checkedAt: new Date().toLocaleString() }; });
  autoUpdater.on("update-downloaded", (info: UpdateInfo) => {
    status = { state: "downloaded", version: info.version };
    log("info", `update: ${info.version} downloaded`);
    if (!prompted) { prompted = true; askRestart(info.version, false); }
  });
  autoUpdater.on("error", (e) => {
    status = { state: "error", error: String(e?.message ?? e).slice(0, 200) };
    log("warn", "update failed:", status.error);
  });
  setTimeout(() => void checkForUpdates(), 20_000);
  timer = setInterval(() => void checkForUpdates(), CHECK_EVERY_MS);
}

export function stopUpdater(): void {
  if (timer) clearInterval(timer);
  timer = null;
}

export async function checkForUpdates(): Promise<UpdateStatus> {
  if (status.state === "unsupported" && mode !== "manual") return status;
  if (mode === "manual") return checkManual();
  try {
    await autoUpdater.checkForUpdates();
  } catch (e) {
    status = { state: "error", error: String((e as Error)?.message ?? e).slice(0, 200) };
  }
  return status;
}

/** The till has just closed a shift: the quiet moment to update. True when the cashier was asked. */
export function offerUpdateAtShiftClose(): boolean {
  const notice = noticeFor(status.state, mode);
  if (notice === "restart") askRestart(status.version ?? "", true);
  else if (notice === "download") askDownload(status.version ?? "");
  return notice !== "none";
}

/** Menu action: check now and tell the user what happened. */
export async function checkForUpdatesInteractive(): Promise<void> {
  if (status.state === "downloaded") return askRestart(status.version ?? "", false);
  const s = await checkForUpdates();
  if (s.state === "downloaded") return; // the download prompt is already on screen
  if (noticeFor(s.state, mode) === "download") return askDownload(s.version ?? "");
  void dialog.showMessageBox({ type: s.state === "error" ? "warning" : "info", title: "EasAlpha POS update", message: describeUpdateStatus(s), buttons: ["OK"] });
}
