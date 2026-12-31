// Which pages may use the desktop app's bridge (printers, backup file) and where the till's window may go.
// Pure, so every rule is tested without Electron.
//
// Before 0.7.0 the checks compared the start of the address, so "https://easalpha.com.evil.test" passed as
// "https://easalpha.com", and a page the window had wandered to could print, open the drawer and read the backup.

/** Scheme, host and port of an address, or null when it is not a web address. */
export function originOf(url: string): string | null {
  try {
    const u = new URL(String(url).trim());
    return u.protocol === "http:" || u.protocol === "https:" ? u.origin : null;
  } catch {
    return null;
  }
}

/** True when `url` is a page of the web app at `webUrl`: the same scheme, host and port, never a look-alike. */
export function isAppPage(url: string | null | undefined, webUrl: string): boolean {
  const a = originOf(url ?? "");
  const app = originOf(webUrl);
  if (a === null || app === null) return false;
  // The same host over https when the setting says http: a server that sends its visitors on to https.
  return a === app || (app.startsWith("http://") && !/:\d+$/.test(app) && a === "https://" + app.slice("http://".length));
}

/** file:///.../ui/offline.html?url=... and nothing else on the disk. */
export function isOwnFile(url: string | null | undefined, file: string): boolean {
  try {
    const u = new URL(String(url ?? ""));
    if (u.protocol !== "file:") return false;
    const want = new URL("file://" + (file.startsWith("/") ? "" : "/") + file.replace(/\\/g, "/"));
    return decodeURIComponent(u.pathname).toLowerCase() === decodeURIComponent(want.pathname).toLowerCase();
  } catch {
    return false;
  }
}

export type NavigationVerdict = "stay" | "browser" | "block";

/** Where a link clicked in the till's window goes: the web app stays in the window, another web site opens in the
 *  computer's browser, anything else (a file, a script address) goes nowhere. */
export function navigationVerdict(url: string, webUrl: string, offlineFile: string): NavigationVerdict {
  if (isAppPage(url, webUrl) || isOwnFile(url, offlineFile)) return "stay";
  // "Write to us" and phone links are handed to the computer's mail and phone apps.
  return originOf(url) || /^(mailto|tel):/i.test(String(url).trim()) ? "browser" : "block";
}

/** "Sky Cafe - EasAlpha POS", or "EasAlpha POS" until the till has said whose it is. */
export function windowTitle(business?: string | null): string {
  const name = String(business ?? "").replace(/\s+/g, " ").trim().slice(0, 60);
  return name ? `${name} - EasAlpha POS` : "EasAlpha POS";
}

/** "Windows 11, 64-bit (app 32-bit)" for the About window, so support knows what the client's computer is. */
export function systemLine(platform: string, release: string, arch: string, env: Record<string, string | undefined> = {}): string {
  const appBits = arch === "ia32" ? "32-bit" : arch === "arm64" ? "ARM 64-bit" : "64-bit";
  if (platform === "win32") {
    const [major, , build] = release.split(".").map((n) => Number(n));
    const name = major === 10 ? (build >= 22000 ? "Windows 11" : "Windows 10") : release.startsWith("6.1") ? "Windows 7" : release.startsWith("6.2") || release.startsWith("6.3") ? "Windows 8" : "Windows";
    // A 32-bit app on 64-bit Windows runs under WOW64, which sets PROCESSOR_ARCHITEW6432 to the real processor.
    const osBits = arch === "ia32" ? (env.PROCESSOR_ARCHITEW6432 ? "64-bit" : "32-bit") : appBits;
    return `${name} (${release}), ${osBits}${osBits === appBits ? "" : `; this app is the ${appBits} one`}`;
  }
  if (platform === "darwin") return `macOS (Darwin ${release}), ${arch === "arm64" ? "Apple Silicon" : "Intel"}`;
  return `Linux ${release}, ${appBits}`;
}

/** What to do when the till's screen has crashed: open it again, unless it keeps crashing. */
export function crashAction(earlier: number[], now: number, windowMs = 60_000, limit = 3): { action: "reload" | "ask"; times: number[] } {
  const times = [...earlier.filter((t) => now - t < windowMs), now];
  return { action: times.length >= limit ? "ask" : "reload", times };
}
