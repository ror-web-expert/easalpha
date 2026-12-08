import { describe, expect, it } from "vitest";
import { khataAccountLines, paymentLineLabel } from "./receipt-format";

const money = (minor: number) => `Rs ${(minor / 100).toLocaleString("en-PK")}`;
const acct = (name: string, amount_minor: number, balance_minor: number, khata_no: number | null = 12) => ({ name, khata_no, amount_minor, balance_minor });

describe("receipt split bill lines", () => {
  it("names the payer after the method only when the part names one", () => {
    expect(paymentLineLabel({ method: "khata", method_name: "Khata (account)", payer: { name: "Ali Raza" } })).toBe("Khata (account) · Ali Raza");
    expect(paymentLineLabel({ method: "cash", method_name: "Cash" })).toBe("Cash");
    expect(paymentLineLabel({ method: "cash", payer: null })).toBe("Cash");
  });

  it("lists each account on a split bill, and nothing extra for an ordinary account sale", () => {
    const ordinary = { balance_minor: 50000, accounts: [acct("Ali Raza", 50000, 50000)] };
    expect(khataAccountLines(ordinary, { name: "Ali Raza" }, money)).toEqual([]);
    const split = { balance_minor: 30000, accounts: [acct("Bilal Ahmed", 30000, 30000, 7), acct("Hamza Khan", 30000, 80000, null)] };
    expect(khataAccountLines(split, { name: "Ali Raza" }, money)).toEqual([
      { label: "Bilal Ahmed (Khata 7)", share: "Rs 300", balance: "Rs 300" },
      { label: "Hamza Khan", share: "Rs 300", balance: "Rs 800" },
    ]);
    // One account, but not the order's customer (or the order names nobody): say whose it is.
    expect(khataAccountLines({ balance_minor: 30000, accounts: [acct("Hamza Khan", 30000, 30000)] }, null, money)).toEqual([{ label: "Hamza Khan (Khata 12)", share: "Rs 300", balance: "Rs 300" }]);
    expect(khataAccountLines({ balance_minor: -500, accounts: [acct("Hamza Khan", 30000, -500)] }, { name: "Ali Raza" }, money)[0].balance).toBe("Rs 5 in credit");
    expect(khataAccountLines(null, null, money)).toEqual([]);
    expect(khataAccountLines({ balance_minor: 100 }, { name: "Ali" }, money)).toEqual([]); // an older receipt without accounts
  });
});
