import { describe, expect, it } from "vitest";
import { ApiError } from "@/lib/api";
import { referenceNeeded, referenceUsed } from "./khata-reference";

describe("the reference of a khata payment", () => {
  it("is needed for a bank, card, wallet or QR, whatever the method's own switch says, and never for cash", () => {
    expect(["bank", "card", "wallet", "qr"].every((kind) => referenceNeeded({ kind, needs_reference: false }))).toBe(true);
    expect(referenceNeeded({ kind: "cash", needs_reference: false })).toBe(false);
    expect(referenceNeeded({ kind: "custom", needs_reference: true })).toBe(true);
    expect(referenceNeeded(undefined)).toBe(false);
  });
  it("reads the server's refusal of a used reference and nothing else", () => {
    expect(referenceUsed(new ApiError("khata.reference_used", "Reference X is already on receipt #2", 409))).toBe("Reference X is already on receipt #2");
    expect(referenceUsed(new ApiError("day.locked", "closed", 409))).toBeNull();
  });
});
