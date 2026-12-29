import { describe, expect, it } from "vitest";
import { parseWedge, workerByFingerprint } from "./helpers";
import { fingerprintHash } from "./fingerprint";

// 29 Dec 2026 review: the kiosk dropped any reader input shorter than three characters as noise, while both enrol
// dialogs accept the short ids biometric devices give ("42", "7"). A worker enrolled with one was ignored at the kiosk
// with no message and no sound. A short input is still noise, unless it is the id of an enrolled worker.
describe("a reader id of one or two characters", () => {
  const salt = "c0ffee";
  // the kiosk's list carries each id only as a hash; the admin's (and an old stored list) carries it plain
  const workers = [
    { id: "e1", name: "Akbar", fingerprint_hash: fingerprintHash(salt, "42") },
    { id: "e2", name: "Bilal", fingerprint_id: "7" },
    { id: "e3", name: "Chand", fingerprint_hash: fingerprintHash(salt, "FP-001") },
  ];
  const enrolled = (id: string) => !!workerByFingerprint(workers, id, salt);

  it("is read when it is an enrolled worker's id", () => {
    expect(parseWedge("42", enrolled)).toBe("42");
    expect(parseWedge("7\n", enrolled)).toBe("7");
    expect(workerByFingerprint(workers, parseWedge("42", enrolled)!, salt)?.name).toBe("Akbar");
  });

  it("is still noise when nobody is enrolled with it", () => {
    expect(parseWedge("43", enrolled)).toBeNull();
    expect(parseWedge("a", enrolled)).toBeNull();
    expect(parseWedge("", enrolled)).toBeNull();
    expect(parseWedge("\u0000", enrolled)).toBeNull();
  });

  it("is noise where there is no list to ask (the counter reads token labels, never shorter than three)", () => {
    expect(parseWedge("42")).toBeNull();
  });

  it("leaves a longer id as it was: read whether or not the kiosk knows it, so the server can name a new finger", () => {
    expect(parseWedge("FP-001", enrolled)).toBe("FP-001");
    expect(parseWedge("FP-999", enrolled)).toBe("FP-999");
  });
});
