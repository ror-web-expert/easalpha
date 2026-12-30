// A khata payment above what the customer owes (owner's request, 30 Dec 2026: Rs 15,000 typed for a Rs 1,500 khata).
// It may be right (money paid in advance), so it asks once more instead of refusing.
import { formatMoney } from "@/lib/money";

export interface Overpay { extraMinor: number; title: string; text: string }

/** Null when the amount is within the balance, or when nothing is owed: money on a clear khata is an advance on purpose. */
export function overpayWarning(amountMinor: number, balanceMinor: number | null | undefined, currency?: string): Overpay | null {
  const owed = balanceMinor ?? 0;
  if (owed <= 0 || amountMinor <= owed) return null;
  const extraMinor = amountMinor - owed;
  return {
    extraMinor, title: `${formatMoney(amountMinor, currency)} is more than the khata`,
    text: `The khata owes ${formatMoney(owed, currency)}. ${formatMoney(extraMinor, currency)} extra would stay as an advance. Check the amount.`,
  };
}
