import { beforeEach, describe, expect, it } from "vitest";
import { useDeviceStore } from "@/store/device";
import { assignKey, cleanKeys, keyName, standardKey, tillKey, useKeyStore } from "./till-keys";

const signIn = (id: string) => useDeviceStore.setState({ session: { membership: { id } } as never });
describe("the till's own keys", () => {
  beforeEach(() => { localStorage.clear(); useKeyStore.setState({ member: null, map: cleanKeys(null) }); signIn("m1"); });

  it("swaps two actions rather than giving both one key", () => {
    const m = assignKey(cleanKeys(null), "F1", "F2");
    expect([m.F1, m.F2]).toEqual(["F2", "F1"]);
  });
  it("reads a pressed key as the standard one, and a given-up key as nothing", () => {
    const m = assignKey(cleanKeys(null), "F1", "F5");
    expect(standardKey(m, "F5")).toBe("F1");
    expect(standardKey(m, "F1")).toBe("");
    expect(standardKey(m, "Escape")).toBe("Escape");
  });
  it("keeps each login's keys apart", () => {
    keyName("F1");
    useKeyStore.getState().save(assignKey(cleanKeys(null), "F1", "F5"));
    expect(tillKey({ key: "F5" })).toBe("F1");
    signIn("m2");
    expect(keyName("F1")).toBe("F1");
    signIn("m1");
    expect(keyName("F1")).toBe("F5");
  });
  it("goes back to the standard keys when the saved copy is damaged", () => {
    expect(cleanKeys({ F1: "F2" })).toEqual(cleanKeys(null));
    expect(cleanKeys("x")).toEqual(cleanKeys(null));
  });
});
