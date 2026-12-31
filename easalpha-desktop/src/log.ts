// A small log file on the till's computer: <userData>/logs/app.log, with one older file beside it (app.log.1).
// Support asks for it when a till "just closed" or would not print; before 0.7.0 nothing was written anywhere.
import fs from "node:fs";
import path from "node:path";

const MAX_BYTES = 512 * 1024;
let file = "";

export function initLog(userDataDir: string): void {
  try {
    const dir = path.join(userDataDir, "logs");
    fs.mkdirSync(dir, { recursive: true });
    file = path.join(dir, "app.log");
  } catch {
    file = "";
  }
}

export function logFile(): string {
  return file;
}

function text(v: unknown): string {
  if (v instanceof Error) return v.stack ?? v.message;
  if (typeof v === "string") return v;
  try {
    return JSON.stringify(v);
  } catch {
    return String(v);
  }
}

/** Never throws: a log that cannot be written must not stop a sale or a print. */
export function log(level: "info" | "warn" | "error", ...what: unknown[]): void {
  if (!file) return;
  try {
    const line = `${new Date().toISOString()} ${level.toUpperCase()} ${what.map(text).join(" ").replace(/\r?\n/g, "\n    ").slice(0, 4000)}\n`;
    try {
      if (fs.statSync(file).size + line.length > MAX_BYTES) fs.renameSync(file, file + ".1");
    } catch {
      /* no file yet */
    }
    fs.appendFileSync(file, line, "utf8");
  } catch {
    /* disk full or read-only */
  }
}
