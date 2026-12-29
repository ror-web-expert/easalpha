import { describe, expect, it } from "vitest";
import type { SettingKey } from "@/lib/types";
import { changedValues, controlFor, editValue, payloadValue } from "./settings-screen";

// 29 Dec 2026 review: the Print Server token was drawn as a masked secret because its key ends in ".token", but the
// server returns it as plain text (tablets read it to print), so after a save the badge still said "not set" and the
// token could never be cleared: a blank secret field means "keep the current one".
const k = (key: string, value: unknown = null): SettingKey => ({ key, group: "point_of_sale", screen: "Print Server", type: "string", label: key, value, default: null });

describe("the Print Server token", () => {
  const token = k("pos.print_server.token", "K7PQ2M9X");

  it("is an ordinary text field that shows the saved token", () => {
    expect(controlFor(token).control).toBe("text");
    expect(editValue(token)).toBe("K7PQ2M9X");
  });

  it("can be changed and cleared", () => {
    const original = { [token.key]: editValue(token) };
    expect(changedValues(original, { [token.key]: "NEW12345" })).toEqual({ [token.key]: "NEW12345" });
    expect(changedValues(original, { [token.key]: "" })).toEqual({ [token.key]: "" });
    expect(payloadValue(token, "")).toBeNull(); // what PATCH /settings takes as "no token"
    expect(payloadValue(token, "NEW12345")).toBe("NEW12345");
  });

  it("leaves the keys the server masks as secrets", () => {
    for (const key of ["tax.pra.access_code", "tax.pra.bearer_token", "whatsapp.api.access_token"]) {
      expect(controlFor(k(key, "set")).control).toBe("secret");
      expect(editValue(k(key, "set"))).toBe("");
    }
  });
});
