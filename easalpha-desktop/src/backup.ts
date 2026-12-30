// A copy on this computer's disk of everything the till has not yet got to the server, and of each closed shift.
//
// The till keeps its unsent sales in the browser's own storage (IndexedDB). That survives closing the app and the
// computer, but not "Clear browsing data", a broken profile or a re-install that removes it. So every record the till
// queues is also written here the moment it is made, and marked done when the server has it. When the till starts and
// its queue is missing a record that this file still holds as not done, the till puts it back and sends it.
//
//   <userData>/backup/queue-2026-12-30.jsonl   one line per event: {"op":"put",...} or {"op":"done",...}
//   <userData>/backup/shift-2026-12-30-2140-1a2b3c4d.json and .csv   the orders of a shift, written when it is closed
//
// Files are kept KEEP_DAYS days. A record that never reached the server is never deleted with its file: it is carried
// into today's file first.
import fs from "node:fs";
import path from "node:path";

export const KEEP_DAYS = 7;
/** One record is an order with its lines: a few KB. Anything larger than this is not the till's. */
export const MAX_RECORD_BYTES = 2 * 1024 * 1024;
/** A shift's orders. A busy day is a few MB. */
export const MAX_SHIFT_BYTES = 64 * 1024 * 1024;

export interface BackupRecord {
  id: string;
  type: string;
  /** The business the record belongs to: a till paired to another business never gets it back. */
  business_id: string;
  [key: string]: unknown;
}

export interface BackupInfo { dir: string; files: number; pending: number; keepDays: number; bytes: number }

/** A record the server has: its id, and the number of the copy it took (backup_v) when the till numbers its copies. */
type Done = { id: string; v?: number };
type Line = { op: "put"; at: string; rec: BackupRecord } | { op: "done"; at: string; ids: Done[] };

/** The fields that sign a record as a staff member. Needed to send it; removed from the copy once it was sent. */
const KEY_FIELDS = ["sync_key", "sync_key_id", "patched_key", "patched_key_id"];

let dir = "";

export function initBackup(userDataDir: string, now: Date = new Date()): void {
  dir = path.join(userDataDir, "backup");
  try {
    fs.mkdirSync(dir, { recursive: true });
    prune(now);
  } catch {
    // A read-only or full disk: the till still works from its own storage.
  }
}

export function backupDir(): string {
  return dir;
}

const pad = (n: number) => String(n).padStart(2, "0");
/** The computer's own date: the files are for the person at this computer. */
export const dayOf = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const queueFile = (day: string) => path.join(dir, `queue-${day}.jsonl`);
const QUEUE_RE = /^queue-(\d{4}-\d{2}-\d{2})\.jsonl$/;
const SHIFT_RE = /^shift-(\d{4}-\d{2}-\d{2})-.*\.(json|csv)$/;

/** Written and flushed to the disk before the call returns: a power cut right after a sale must not lose the line. */
function append(file: string, text: string): void {
  const fd = fs.openSync(file, "a");
  try {
    fs.writeSync(fd, text);
    fs.fsyncSync(fd);
  } finally {
    fs.closeSync(fd);
  }
}

function writeWhole(file: string, text: string): void {
  const tmp = `${file}.tmp`;
  const fd = fs.openSync(tmp, "w");
  try {
    fs.writeSync(fd, text);
    fs.fsyncSync(fd);
  } finally {
    fs.closeSync(fd);
  }
  fs.renameSync(tmp, file);
}

function validRecord(rec: unknown): rec is BackupRecord {
  if (!rec || typeof rec !== "object") return false;
  const r = rec as Record<string, unknown>;
  return typeof r.id === "string" && !!r.id && r.id.length <= 200 && typeof r.type === "string" && !!r.type && typeof r.business_id === "string" && !!r.business_id;
}

function doneIds(ids: unknown[]): Done[] {
  const out: Done[] = [];
  for (const x of ids) {
    if (typeof x === "string" && x && x.length <= 200) out.push({ id: x });
    else if (x && typeof x === "object" && typeof (x as Done).id === "string" && (x as Done).id && (x as Done).id.length <= 200) {
      const v = (x as Done).v;
      out.push(typeof v === "number" && Number.isFinite(v) ? { id: (x as Done).id, v } : { id: (x as Done).id });
    }
  }
  return out;
}

function readLines(file: string): Line[] {
  let text = "";
  try {
    text = fs.readFileSync(file, "utf8");
  } catch {
    return [];
  }
  const out: Line[] = [];
  for (const row of text.split("\n")) {
    if (!row.trim()) continue;
    try {
      const l = JSON.parse(row) as Line;
      if (l.op === "put" && validRecord(l.rec)) out.push(l);
      else if (l.op === "done" && Array.isArray(l.ids)) out.push({ ...l, ids: doneIds(l.ids) });
    } catch {
      // A line cut short by a power failure: the ones around it are still good.
    }
  }
  return out;
}

function queueDays(): string[] {
  if (!dir) return [];
  try {
    return fs.readdirSync(dir).map((f) => QUEUE_RE.exec(f)?.[1]).filter((d): d is string => !!d).sort();
  } catch {
    return [];
  }
}

/** Every record written and not marked done since, oldest first, with the day of the file that holds it. */
function pendingByDay(): Map<string, { rec: BackupRecord; day: string; at: string }> {
  const pending = new Map<string, { rec: BackupRecord; day: string; at: string }>();
  for (const day of queueDays()) {
    for (const l of readLines(queueFile(day))) {
      if (l.op === "put") {
        pending.delete(l.rec.id); // a newer copy takes the newer place
        pending.set(l.rec.id, { rec: l.rec, day, at: l.at });
      } else {
        for (const d of l.ids) {
          const p = pending.get(d.id);
          // A copy written after the one the server took (the order was changed again meanwhile) is still waiting.
          if (p && !(typeof d.v === "number" && typeof p.rec.backup_v === "number" && p.rec.backup_v > d.v)) pending.delete(d.id);
        }
      }
    }
  }
  return pending;
}

/** The till queued a record, or changed one that is waiting. False when it could not be written. */
export function backupPut(rec: unknown, now: Date = new Date()): boolean {
  if (!dir || !validRecord(rec)) return false;
  try {
    const text = JSON.stringify({ op: "put", at: now.toISOString(), rec } satisfies Line) + "\n";
    if (Buffer.byteLength(text) > MAX_RECORD_BYTES) return false;
    append(queueFile(dayOf(now)), text);
    return true;
  } catch {
    return false;
  }
}

/** The server has these records (or a manager dismissed them on the till): they are not put back again.
 *  Each is an id, or { id, v } naming the copy the server took. */
export function backupDone(ids: unknown, now: Date = new Date()): boolean {
  if (!dir || !Array.isArray(ids)) return false;
  const clean = doneIds(ids).slice(0, 5000);
  if (!clean.length) return true;
  try {
    append(queueFile(dayOf(now)), JSON.stringify({ op: "done", at: now.toISOString(), ids: clean } satisfies Line) + "\n");
    return true;
  } catch {
    return false;
  }
}

/** What this business's till wrote here and the server never took, in the order it was made. */
export function backupPending(businessId: unknown): BackupRecord[] {
  if (typeof businessId !== "string" || !businessId) return [];
  return [...pendingByDay().values()].map((p) => p.rec).filter((r) => r.business_id === businessId);
}

const safe = (s: unknown, max = 40) => String(s ?? "").replace(/[^A-Za-z0-9_-]/g, "").slice(0, max);

/** One CSV cell: quoted, and a text that a spreadsheet would run as a formula is made plain text. */
function cell(v: unknown): string {
  let s = v === null || v === undefined ? "" : String(v);
  if (/^[=+\-@\t\r]/.test(s) && typeof v !== "number") s = `'${s}`;
  return `"${s.replace(/"/g, '""')}"`;
}

/**
 * The orders of a closed shift, as the till has them: a .json with everything and a .csv a person can open.
 * `doc.rows` is the table for the .csv (first row the headings); the rest is kept as it is in the .json.
 */
export function backupSaveShift(doc: unknown, now: Date = new Date()): { ok: boolean; file?: string; error?: string } {
  if (!dir) return { ok: false, error: "No backup folder" };
  if (!doc || typeof doc !== "object") return { ok: false, error: "Nothing to save" };
  const d = doc as { shift_id?: unknown; rows?: unknown };
  try {
    const json = JSON.stringify({ saved_at: now.toISOString(), ...(doc as Record<string, unknown>), rows: undefined }, null, 1);
    if (Buffer.byteLength(json) > MAX_SHIFT_BYTES) return { ok: false, error: "The shift is too large to save" };
    const base = path.join(dir, `shift-${dayOf(now)}-${pad(now.getHours())}${pad(now.getMinutes())}-${safe(d.shift_id, 8) || "shift"}`);
    writeWhole(`${base}.json`, json);
    if (Array.isArray(d.rows)) {
      const csv = d.rows.filter(Array.isArray).map((r) => (r as unknown[]).map(cell).join(",")).join("\r\n");
      writeWhole(`${base}.csv`, `\ufeff${csv}\r\n`); // the mark Excel needs to read Urdu and other names
    }
    prune(now);
    return { ok: true, file: `${base}.json` };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Could not write the file" };
  }
}

export function backupInfo(): BackupInfo {
  let files = 0;
  let bytes = 0;
  try {
    for (const f of fs.readdirSync(dir)) {
      if (!QUEUE_RE.test(f) && !SHIFT_RE.test(f)) continue;
      files += 1;
      bytes += fs.statSync(path.join(dir, f)).size;
    }
  } catch {}
  return { dir, files, bytes, pending: pendingByDay().size, keepDays: KEEP_DAYS };
}

/** The first day whose files are kept: today and the six days before it. */
function cutoffDay(now: Date): string {
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - (KEEP_DAYS - 1));
  return dayOf(d);
}

/**
 * Deletes files older than KEEP_DAYS days. A record that is still waiting in an old file is written into today's file
 * first, so it is never deleted. In the files that stay, a record the server has taken loses the key that signed it.
 */
export function prune(now: Date = new Date()): void {
  if (!dir) return;
  const cutoff = cutoffDay(now);
  const today = dayOf(now);
  const pending = pendingByDay();
  const carried = [...pending.values()].filter((p) => p.day < cutoff);
  if (carried.length) {
    append(queueFile(today), carried.map((p) => JSON.stringify({ op: "put", at: p.at, rec: p.rec } satisfies Line)).join("\n") + "\n");
  }
  for (const f of fs.readdirSync(dir)) {
    const day = QUEUE_RE.exec(f)?.[1] ?? SHIFT_RE.exec(f)?.[1];
    if (day && day < cutoff) fs.rmSync(path.join(dir, f), { force: true });
    else if (f.endsWith(".tmp")) fs.rmSync(path.join(dir, f), { force: true });
  }
  // Earlier days are not written to again: their sent records keep what was sold, without the staff member's key.
  for (const day of queueDays()) {
    if (day >= today) continue;
    const lines = readLines(queueFile(day));
    let changed = false;
    const out = lines.map((l) => {
      const waiting = l.op === "put" ? pending.get(l.rec.id) : undefined;
      if (l.op !== "put" || (waiting?.day === day && waiting.at === l.at) || !KEY_FIELDS.some((k) => k in l.rec)) return l;
      changed = true;
      const rec = { ...l.rec };
      for (const k of KEY_FIELDS) delete rec[k];
      return { ...l, rec };
    });
    if (changed) writeWhole(queueFile(day), out.map((l) => JSON.stringify(l)).join("\n") + "\n");
  }
}
