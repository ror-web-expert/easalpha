import { describe, expect, it } from "vitest";
import { avatarTint, initials, statusBadge } from "./simple-chrome";

// Owner's report, 22 Dec 2026: an order kept "Unpaid, pay later" read Paid after more items were added to it.
describe("statusBadge", () => {
  it("reads Paid only when a completed order's money is in", () => {
    expect(statusBadge("closed", "paid").label).toBe("Paid");
    expect(statusBadge("paid", null).label).toBe("Paid");
    expect(statusBadge("closed", "unpaid")).toEqual({ label: "Unpaid", className: "bg-rose-100 text-rose-800" });
    expect(statusBadge("closed", "partial").label).toBe("Part paid");
    expect(statusBadge("closed", "refunded").label).toBe("Refunded");
  });
  it("names the open states as the screens show them", () => {
    expect(statusBadge("placed", "unpaid").label).toBe("Preparing");
    expect(statusBadge("preparing", "paid").label).toBe("Preparing");
    expect(statusBadge("ready").label).toBe("Ready");
    expect(statusBadge("dispatched").label).toBe("On the way");
    expect(statusBadge("draft").label).toBe("Draft");
    expect(statusBadge("held").label).toBe("Held");
    expect(statusBadge("voided").label).toBe("Voided");
  });
});

describe("avatars", () => {
  it("takes up to two initials", () => {
    expect(initials("Ali Raza Khan")).toBe("AR");
    expect(initials("  usman ")).toBe("U");
    expect(initials("")).toBe("?");
    // Review of 22 Dec 2026: an emoji used to split into half a character in the avatar.
    expect(initials("Ali 😀")).toBe("A");
    expect(initials("😀 Bilal")).toBe("B");
    expect(initials("😀")).toBe("?");
    expect(initials("عمر فاروق")).toBe("عف");
  });
  it("gives a person the same soft colour every time", () => {
    expect(avatarTint("w-1")).toBe(avatarTint("w-1"));
    expect(avatarTint("w-1")).toMatch(/^bg-\w+-100 text-\w+-800$/);
  });
});
