import { describe, expect, it } from "vitest";
import { auditNotes } from "./audit-filters";

describe("auditNotes", () => {
  it("names a record that was added or deleted", () => {
    expect(auditNotes({ before: null, after: { id: "1", name: "Zinger Burger", price_minor: 45000 } })).toBe("Zinger Burger");
    expect(auditNotes({ before: { id: "1", name: "Chai" }, after: null })).toBe("Chai");
  });
  it("gives the reason first, and the changed fields of an update", () => {
    expect(auditNotes({ before: null, after: { name: "x", reason: "Kitchen closed" } })).toBe("Kitchen closed");
    expect(auditNotes({ before: { name: "a", base_price_minor: 1 }, after: { name: "a", base_price_minor: 2 } })).toBe("Changed base price minor");
    expect(auditNotes({ before: null, after: { id: "1", unit: "kg" } })).toBe("Changed id, unit");
    expect(auditNotes({ before: null, after: null })).toBe("-");
  });
});
