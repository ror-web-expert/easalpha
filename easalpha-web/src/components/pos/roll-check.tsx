"use client";
// The roll / employee number is checked while it is typed (30 Dec 2026): one number, one person. Online the server
// answers; with no internet the till's own customer list does, and the server checks again when it syncs.
import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import type { Customer, DuplicateCustomer } from "@/lib/types";
import { useCustomerStore } from "@/store/customers";
import { useDebounced } from "@/lib/hooks";

export type RollOwner = Pick<Customer, "id" | "name" | "khata_no">;
const same = (a: string | null | undefined, b: string) => (a ?? "").trim().replace(/\s+/g, " ").toLowerCase() === b.toLowerCase();

/** Who already has this number, or null. */
export function useRollOwner(roll: string): RollOwner | null {
  const typed = roll.trim().replace(/\s+/g, " ");
  const asked = useDebounced(typed, 300);
  const byId = useCustomerStore((s) => s.byId);
  const [found, setFound] = useState<{ roll: string; owner: RollOwner | null }>({ roll: "", owner: null });
  useEffect(() => {
    if (!asked) return;
    let live = true;
    const local = [...byId.values()].find((c) => same(c.member_no, asked) && c.status !== "deactivated") as RollOwner | undefined;
    api<{ data: DuplicateCustomer[] }>("/customers/duplicates", { auth: "pos", query: { member_no: asked } })
      .then((r) => { if (live) setFound({ roll: asked, owner: (r.data.find((c) => same(c.member_no, asked)) as RollOwner | undefined) ?? null }); })
      .catch(() => { if (live) setFound({ roll: asked, owner: local ?? null }); });
    return () => { live = false; };
  }, [asked, byId]);
  return typed && found.roll === typed ? found.owner : null;
}
