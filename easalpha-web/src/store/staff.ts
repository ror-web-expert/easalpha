"use client";
// The branch's staff as the till knows them, for the waiter picker (docs/WAITER-ORDERS-PLAN-2026-12.md). The sync pull
// sends every member of the branch (sync/changes.rb staff_payload) and the till keeps the list in its database, so the
// picker works with no internet; online, opening the picker asks GET /staff for the active order takers as well, so a
// till that downloaded its catalogue a moment ago is not waiting for the first pull.
import { create } from "zustand";
import { api } from "@/lib/api";
import { kvGet, kvSet } from "@/lib/db";
import type { Membership, TillStaff } from "@/lib/types";

const RECENT_MAX = 6;

interface StaffState {
  staff: TillStaff[];
  /** The waiters picked most recently, latest first: the picker shows them first. */
  recent: string[];
  loaded: boolean;
  load: () => Promise<void>;
  /** The pull's staff rows: new or changed members replace their copy; a member the pull drops stays as last known. */
  apply: (rows: TillStaff[] | undefined) => Promise<void>;
  /** GET /staff: the active order takers from the server, merged in (online only; a failure keeps the list). */
  refresh: () => Promise<void>;
  remember: (id: string) => Promise<void>;
}

function merge(list: TillStaff[], rows: TillStaff[]): TillStaff[] {
  const map = new Map(list.map((x) => [x.id, x]));
  rows.forEach((r) => { if (r && typeof r === "object" && typeof r.id === "string") map.set(r.id, { ...map.get(r.id), ...r }); });
  return [...map.values()];
}

export const useStaffStore = create<StaffState>((set, get) => ({
  staff: [],
  recent: [],
  loaded: false,
  load: async () => {
    const [staff, recent] = await Promise.all([kvGet<TillStaff[]>("staff"), kvGet<string[]>("recent_waiters")]);
    set({ staff: staff ?? [], recent: recent ?? [], loaded: true });
  },
  apply: async (rows) => {
    if (!rows?.length) return;
    const staff = merge(get().staff, rows);
    await kvSet("staff", staff);
    set({ staff });
  },
  refresh: async () => {
    try {
      const r = await api<{ data: Membership[] }>("/staff", { auth: "pos", query: { staff_type: "order_taker", status: "active" } });
      const rows: TillStaff[] = r.data.map((m) => ({ id: m.id, name: m.user?.name ?? "", role: m.role?.name ?? "", role_key: m.role?.system_key ?? null, status: m.status, staff_type: m.staff_type, all_branches: m.all_branches, branch_ids: m.branch_ids }));
      // Someone active on the till's list but not in the server's answer was deactivated or moved since: they drop out of the picker.
      const ids = new Set(rows.map((x) => x.id));
      const kept = get().staff.map((s) => (s.staff_type === "order_taker" && s.status === "active" && !ids.has(s.id) ? { ...s, status: "deactivated" } : s));
      const staff = merge(kept, rows);
      await kvSet("staff", staff);
      set({ staff });
    } catch {}
  },
  remember: async (id) => {
    const recent = [id, ...get().recent.filter((x) => x !== id)].slice(0, RECENT_MAX);
    await kvSet("recent_waiters", recent);
    set({ recent });
  },
}));
