import { auditNotes } from "@/components/admin/audit-filters";
import { formatMoney } from "@/lib/money";
import type { SuperActivityRow } from "@/lib/types";

/** The item and its price or total when the record holds one: "Zinger Burger · Rs 450". */
export function activityDetails(a: Pick<SuperActivityRow, "before" | "after">): string {
  const note = auditNotes(a);
  const row = !a.before !== !a.after ? (a.after ?? a.before)! : {};
  const amount = ["base_price_minor", "price_minor", "total_minor", "amount_minor"].map((k) => row[k]).find((v): v is number => typeof v === "number" && v > 0);
  if (amount === undefined) return note;
  return note.startsWith("Changed ") ? formatMoney(amount, "PKR") : `${note} · ${formatMoney(amount, "PKR")}`;
}
