import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { backupDir, backupDone, backupInfo, backupPending, backupPut, backupSaveShift, initBackup, prune } from "./backup";

const fresh = (now?: Date) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "easalpha-backup-"));
  initBackup(dir, now);
  return dir;
};
const rec = (id: string, extra: Record<string, unknown> = {}) => ({ id, type: "order", business_id: "biz-1", payload: { total_minor: 30000 }, ...extra });
const at = (day: number, hour = 12) => new Date(2026, 11, day, hour, 0, 0);

test("a queued record is on the disk at once, and gone from the pending list once the server has it", () => {
  const dir = fresh();
  assert.equal(backupPut(rec("a")), true);
  assert.equal(backupPut(rec("b")), true);
  assert.deepEqual(backupPending("biz-1").map((r) => r.id), ["a", "b"]);
  assert.equal(fs.readdirSync(backupDir()).length, 1);
  assert.equal(backupDone(["a"]), true);
  assert.deepEqual(backupPending("biz-1").map((r) => r.id), ["b"]);
  fs.rmSync(dir, { recursive: true, force: true });
});

test("the newest copy of a record wins, and a record queued again after it was sent is pending again", () => {
  const dir = fresh();
  backupPut(rec("a", { payload: { total_minor: 100 } }));
  backupPut(rec("b"));
  backupPut(rec("a", { payload: { total_minor: 250 } }));
  const p = backupPending("biz-1");
  assert.deepEqual(p.map((r) => r.id), ["b", "a"]);
  assert.deepEqual(p[1].payload, { total_minor: 250 });
  backupDone(["a"]);
  backupPut(rec("a", { type: "order_update" })); // an update shares its order's id
  assert.deepEqual(backupPending("biz-1").map((r) => `${r.id}:${r.type}`), ["b:order", "a:order_update"]);
  fs.rmSync(dir, { recursive: true, force: true });
});

test("a record changed again after the copy the server took stays pending", () => {
  const dir = fresh();
  backupPut(rec("a", { backup_v: 1 }));
  backupPut(rec("a", { backup_v: 2, payload: { total_minor: 999 } })); // changed while the first copy was being sent
  backupDone([{ id: "a", v: 1 }]);
  assert.deepEqual(backupPending("biz-1").map((r) => r.backup_v), [2]);
  backupDone([{ id: "a", v: 2 }]);
  assert.deepEqual(backupPending("biz-1"), []);
  fs.rmSync(dir, { recursive: true, force: true });
});

test("a till paired to another business gets nothing of this one", () => {
  const dir = fresh();
  backupPut(rec("a"));
  backupPut(rec("z", { business_id: "biz-2" }));
  assert.deepEqual(backupPending("biz-2").map((r) => r.id), ["z"]);
  assert.deepEqual(backupPending(""), []);
  assert.deepEqual(backupPending(undefined), []);
  fs.rmSync(dir, { recursive: true, force: true });
});

test("what is not a till record is refused, and a broken line does not hide the others", () => {
  const dir = fresh();
  assert.equal(backupPut(null), false);
  assert.equal(backupPut({ id: "a", type: "order" }), false); // no business
  assert.equal(backupPut(rec("big", { payload: { x: "y".repeat(3 * 1024 * 1024) } })), false);
  backupPut(rec("a"));
  const file = path.join(backupDir(), fs.readdirSync(backupDir())[0]);
  fs.appendFileSync(file, '{"op":"put","at":"2026-12-30T10:00:00Z","rec":{"id":"cut"'); // the power went mid-line
  fs.appendFileSync(file, "\n");
  backupPut(rec("b"));
  assert.deepEqual(backupPending("biz-1").map((r) => r.id), ["a", "b"]);
  fs.rmSync(dir, { recursive: true, force: true });
});

test("files are kept seven days; a record that never reached the server is carried over, never deleted", () => {
  const dir = fresh(at(20));
  backupPut(rec("old-sent"), at(20));
  backupPut(rec("old-waiting"), at(20));
  backupDone(["old-sent"], at(20));
  backupPut(rec("day-24"), at(24));
  backupSaveShift({ shift_id: "s-old", orders: [] }, at(20));
  backupSaveShift({ shift_id: "s-new", orders: [] }, at(24));

  prune(at(26)); // day 20 is the seventh day back: still kept
  assert.ok(fs.existsSync(path.join(backupDir(), "queue-2026-12-20.jsonl")));

  prune(at(27));
  const names = fs.readdirSync(backupDir()).sort();
  assert.ok(!names.includes("queue-2026-12-20.jsonl"));
  assert.ok(!names.some((n) => n.startsWith("shift-2026-12-20")));
  assert.ok(names.some((n) => n.startsWith("shift-2026-12-24")));
  assert.ok(names.includes("queue-2026-12-27.jsonl"));
  assert.deepEqual(backupPending("biz-1").map((r) => r.id).sort(), ["day-24", "old-waiting"]);

  prune(at(31)); // run again later: nothing waiting is lost, however old
  assert.deepEqual(backupPending("biz-1").map((r) => r.id).sort(), ["day-24", "old-waiting"]);
  fs.rmSync(dir, { recursive: true, force: true });
});

test("a sent record of an earlier day keeps the sale and loses the staff key; a waiting one keeps its key", () => {
  const dir = fresh(at(28));
  backupPut(rec("sent", { sync_key: "SECRET-1", sync_key_id: "k1" }), at(28));
  backupPut(rec("waiting", { sync_key: "SECRET-2", sync_key_id: "k2" }), at(28));
  backupDone(["sent"], at(28));
  prune(at(29));
  const text = fs.readFileSync(path.join(backupDir(), "queue-2026-12-28.jsonl"), "utf8");
  assert.ok(!text.includes("SECRET-1"));
  assert.ok(text.includes('"total_minor":30000'));
  assert.equal(backupPending("biz-1")[0].sync_key, "SECRET-2");
  fs.rmSync(dir, { recursive: true, force: true });
});

test("a closed shift is saved as a .json and a .csv a spreadsheet opens safely", () => {
  const dir = fresh();
  const r = backupSaveShift({ shift_id: "1a2b3c4d-ffff/../../x", business: "Demo Cafe", orders: [{ id: "o1", total_minor: 30000 }], rows: [["Order", "Customer", "Total"], ["291226-1", '=HYPERLINK("x")', 300], ["291226-2", 'Ali "Raza"', -50]] }, at(29, 21));
  assert.equal(r.ok, true);
  assert.equal(path.dirname(r.file!), backupDir()); // the id cannot steer the file out of the folder
  assert.match(path.basename(r.file!), /^shift-2026-12-29-2100-1a2b3c4d\.json$/);
  const json = JSON.parse(fs.readFileSync(r.file!, "utf8"));
  assert.equal(json.orders[0].total_minor, 30000);
  const csv = fs.readFileSync(r.file!.replace(/\.json$/, ".csv"), "utf8");
  assert.ok(csv.includes(`"'=HYPERLINK(""x"")"`));
  assert.ok(csv.includes('"Ali ""Raza"""'));
  assert.ok(csv.includes('"-50"'));
  const info = backupInfo();
  assert.equal(info.files, 2);
  assert.equal(info.keepDays, 7);
  assert.equal(backupSaveShift(null).ok, false);
  fs.rmSync(dir, { recursive: true, force: true });
});
