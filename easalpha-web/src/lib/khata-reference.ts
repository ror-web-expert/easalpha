// The reference of a khata payment (khata audit of 30 Dec 2026, findings 01 and 05), the API's own rule
// (Payments::Khata.check_reference!): money through a bank, card, wallet or QR names its reference, and one already on
// another receipt is refused unless someone who may adjust accounts says it is other money.
import { ApiError } from "@/lib/api";

const REFERENCE_KINDS = ["bank", "card", "wallet", "qr"];

export function referenceNeeded(method: { kind: string; needs_reference?: boolean } | null | undefined): boolean {
  return !!method && (!!method.needs_reference || REFERENCE_KINDS.includes(method.kind));
}

/** The API's sentence naming the receipt that has the reference, or null for any other error. */
export function referenceUsed(e: unknown): string | null {
  return e instanceof ApiError && e.code === "khata.reference_used" ? e.message : null;
}
