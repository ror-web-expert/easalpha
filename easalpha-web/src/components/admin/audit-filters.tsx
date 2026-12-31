"use client";
import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import type { AuditEntities, AuditLog, Membership, Page } from "@/lib/types";
import type { BadgeVariant } from "@/components/ui";
import { Input, Select } from "@/components/ui";
import { DateRangePicker, FilterBar, SearchInput, type DateRange } from "@/components/admin/page";

/** q is the ARFAPOS Search box (24 Dec 2026): action, entity, identifier or anything inside the before/after snapshots. */
export interface AuditFilters { range: DateRange; userId: string; action: string; table: string; recordId: string; q?: string }

/** Query params for /audit_logs, /audit_logs/insights and the CSV export; empty values are left out. */
export function auditQuery(f: AuditFilters): Record<string, string> {
  const pairs: [string, string][] = [
    ["q", (f.q ?? "").trim()], ["from", f.range.from], ["to", f.range.to], ["user_id", f.userId], ["action_name", f.action], ["table_name", f.table], ["record_id", f.recordId.trim()],
  ];
  return Object.fromEntries(pairs.filter(([, v]) => v !== ""));
}

const DANGER = ["void", "refund", "delete", "bulk_delete", "cancel", "revoke_device", "pin_failed", "pin_set_refused", "stock_cancel", "goods_receipt_cancel", "po_cancel", "qr_reject", "reverse"];
// Changes worth a second look, including what the server corrected or let through when an offline sale was replayed.
const WARNING = ["price_change", "permission_change", "settings_change", "status_change", "approve", "client_time_clamped", "offline_payment_adjusted", "khata_over_limit_offline", "khata_overdue_offline"];

export function actionVariant(action: string): BadgeVariant {
  if (DANGER.includes(action)) return "danger";
  if (WARNING.includes(action)) return "warning";
  return "neutral";
}

/** The entity as people read it ("Order items", "Staff"), from the API's labels or the table's own words (S13: the
 *  Entity filter listed table names). */
export function entityLabel(table: string, labels?: Record<string, string>): string {
  return labels?.[table] ?? table.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());
}

/** The label the API gives an action ("Till clock corrected"); an action it has no label for reads as its words. */
export function actionLabel(action: string, labels?: Record<string, string>): string {
  return labels?.[action] ?? action.replace(/_/g, " ");
}

/** What changed, as a short note: the keys whose value differs between the snapshots, or the reason an action carries. */
export function auditNotes(a: Pick<AuditLog, "before" | "after">): string {
  const after = a.after ?? {};
  const before = a.before ?? {};
  const reason = ["reason", "note", "notes"].map((k) => after[k]).find((v) => typeof v === "string" && v.trim() !== "");
  if (reason) return String(reason);
  // A record added or deleted whole reads as its name ("Zinger Burger"), not as a list of its fields (31 Dec 2026).
  if (!a.before !== !a.after) {
    const row = a.after ?? before;
    const name = ["name", "title", "name_snapshot", "guest_name", "label", "code", "opened_by", "email"].map((k) => row[k]).find((v) => typeof v === "string" && v.trim() !== "");
    if (name) return String(name);
  }
  const changed = Object.keys({ ...before, ...after }).filter((k) => JSON.stringify(before[k]) !== JSON.stringify(after[k]));
  if (!changed.length) return "-";
  const shown = changed.slice(0, 4).map((k) => k.replace(/_/g, " "));
  return `Changed ${shown.join(", ")}${changed.length > 4 ? ` and ${changed.length - 4} more` : ""}`;
}

export function useAuditOptions() {
  const entities = useQuery({ queryKey: ["audit_logs", "entities"], queryFn: () => api<AuditEntities>("/audit_logs/entities"), staleTime: 5 * 60_000 });
  const staff = useQuery({ queryKey: ["staff", "all"], queryFn: () => api<Page<Membership>>("/staff", { query: { limit: 200 } }), staleTime: 5 * 60_000 });
  const actors = (staff.data?.data ?? []).map((m) => ({ id: m.user_id, name: m.user?.name ?? m.user_id.slice(0, 8) })).sort((a, b) => a.name.localeCompare(b.name));
  return { actions: entities.data?.actions ?? [], labels: entities.data?.action_labels ?? {}, entities: entities.data?.data ?? [], entityLabels: entities.data?.entity_labels ?? {}, actors };
}

/** ARFAPOS order: Search | Period | Actor | Action | Entity; the record id box (EasAlpha) only on the Log tab. */
export function AuditFilterBar({ value, onChange, showRecord, showSearch, children }: { value: AuditFilters; onChange: (f: AuditFilters) => void; showRecord?: boolean; showSearch?: boolean; children?: React.ReactNode }) {
  const opts = useAuditOptions();
  const set = (patch: Partial<AuditFilters>) => onChange({ ...value, ...patch });
  return (
    <FilterBar>
      {showSearch ? <SearchInput value={value.q ?? ""} onChange={(q) => set({ q })} placeholder="Search action, entity, identifier or a changed value" className="w-72" /> : null}
      <DateRangePicker value={value.range} onChange={(range) => set({ range })} />
      <Select className="w-auto" value={value.userId} onChange={(e) => set({ userId: e.target.value })} aria-label="Actor">
        <option value="">All actors</option>
        {opts.actors.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
      </Select>
      <Select className="w-auto" value={value.action} onChange={(e) => set({ action: e.target.value })} aria-label="Action">
        <option value="">All actions</option>
        {opts.actions.map((a) => <option key={a} value={a}>{actionLabel(a, opts.labels)}</option>)}
      </Select>
      <Select className="w-auto" value={value.table} onChange={(e) => set({ table: e.target.value })} aria-label="Entity">
        <option value="">All entities</option>
        {opts.entities.map((t) => <option key={t} value={t}>{entityLabel(t, opts.entityLabels)}</option>)}
      </Select>
      {showRecord ? <Input className="w-48 font-mono text-xs" placeholder="Record ID" value={value.recordId} onChange={(e) => set({ recordId: e.target.value })} aria-label="Record ID" /> : null}
      {children}
    </FilterBar>
  );
}
