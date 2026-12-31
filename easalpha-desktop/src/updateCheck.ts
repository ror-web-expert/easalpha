// How this install gets a new version, and the check for the installs that cannot update themselves.
// Pure (no Electron), so it is tested in plain Node.
//
// Windows (NSIS) and the Linux AppImage download a new version and install it when the app closes. macOS installs an
// update only into a signed app, and ours is not signed; a .deb is owned by the system's package manager. Those two
// used to download and fail, or say nothing: they now read the feed's version and tell the cashier to download it.

export type UpdateMode = "auto" | "manual" | "none";

export function updateMode(platform: string, env: Record<string, string | undefined>, packaged: boolean): UpdateMode {
  if (!packaged) return "none";
  if (platform === "darwin") return "manual";
  if (platform === "linux") return env.APPIMAGE ? "auto" : "manual";
  return "auto";
}

/** The file electron-builder writes beside the installers for each system. */
export function feedFile(platform: string): string {
  return platform === "darwin" ? "latest-mac.yml" : platform === "linux" ? "latest-linux.yml" : "latest.yml";
}

/** "version: 0.7.0" out of a latest*.yml; null when the text is not a feed. */
export function parseFeedVersion(yml: string): string | null {
  const m = /^version:\s*['"]?(\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?)['"]?\s*$/m.exec(String(yml));
  return m ? m[1] : null;
}

/** The feed folder baked into the installed app (resources/app-update.yml, generic provider). */
export function parseFeedUrl(appUpdateYml: string): string | null {
  const m = /^url:\s*['"]?(https?:\/\/\S+?)['"]?\s*$/m.exec(String(appUpdateYml));
  return m ? m[1].replace(/\/+$/, "") : null;
}

function parts(v: string): { n: number[]; pre: boolean } {
  const [core, pre] = String(v).trim().replace(/^v/, "").split("-", 2);
  const n = core.split(".").map((x) => Number.parseInt(x, 10) || 0);
  while (n.length < 3) n.push(0);
  return { n, pre: !!pre };
}

/** True when `candidate` is a later version than `current`. A pre-release counts as earlier than its release. */
export function isNewer(candidate: string, current: string): boolean {
  const a = parts(candidate);
  const b = parts(current);
  for (let i = 0; i < 3; i++) if (a.n[i] !== b.n[i]) return a.n[i] > b.n[i];
  return !a.pre && b.pre;
}

/** The Download page of the web app this till uses. */
export function downloadPageUrl(webUrl: string): string {
  return webUrl.replace(/\/+$/, "") + "/download";
}

export type Notice = "none" | "restart" | "download";

/** What to ask the cashier at a quiet moment (the app has just started, or a shift was just closed). */
export function noticeFor(state: string, mode: UpdateMode): Notice {
  if (state === "downloaded" && mode === "auto") return "restart";
  if (state === "manual" && mode === "manual") return "download";
  return "none";
}
