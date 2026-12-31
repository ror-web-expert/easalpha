"use client";
// Adding customers on the till (EASALPHA_POS_SPEC 1.11): one by one, or many from a CSV file.
import { useEffect, useState } from "react";
import { Upload, UserPlus } from "lucide-react";
import { api, errorMessage } from "@/lib/api";
import type { Customer, CustomerGroup } from "@/lib/types";
import { templateTable } from "@/components/admin/customer-accounts-helpers";
import { downloadCsv } from "@/lib/csv";
import { Button, Dialog, Field, Input, MoneyInput, Select } from "@/components/ui";
import { toast } from "@/store/toast";

const BLANK = { name: "", phone: "", email: "", address: "", group_id: "", opening: 0 };

export function AddCustomer({ open, groups, khata, approve, onClose, onSaved }: { open: boolean; groups: CustomerGroup[]; khata: boolean; approve: <T>(fn: (pin?: string) => Promise<T>, label: string) => Promise<T | null>; onClose: () => void; onSaved: () => void }) {
  const [f, setF] = useState(BLANK);
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (open) setF(BLANK); }, [open]);
  const set = (k: keyof typeof BLANK) => (e: { target: { value: string } }) => setF((x) => ({ ...x, [k]: e.target.value }));
  const save = async () => {
    if (!f.name.trim() || busy) return;
    setBusy(true);
    try {
      const c = await approve((pin) => api<Customer>("/customers", { method: "POST", auth: "pos", body: {
        name: f.name.trim(), phone: f.phone.replace(/[\s-]/g, "") || null, email: f.email.trim() || null, group_id: f.group_id || null,
        ...(f.address.trim() ? { addresses: [{ line1: f.address.trim(), is_default: true }] } : {}),
        ...(khata && f.opening > 0 ? { opening_balance_minor: f.opening, opening_reason: "Opening balance" } : {}), approver_pin: pin,
      } }), khata && f.opening > 0 ? `Opening balance for ${f.name.trim()}` : `Add ${f.name.trim()}`);
      if (!c) return;
      toast.success("Customer added", c.khata_no ? `Khata #${c.khata_no}` : c.name);
      onSaved();
    } catch (e) { toast.error("Could not add the customer", errorMessage(e)); }
    finally { setBusy(false); }
  };
  return (
    <Dialog open={open} onClose={onClose} title="Add customer" size="md" icon={<UserPlus className="h-6 w-6" />}
      footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><button type="submit" form="till-add-customer" disabled={!f.name.trim() || busy} className="h-11 rounded-[10px] bg-teal-700 px-6 text-sm font-bold text-white hover:bg-teal-800 disabled:opacity-40">{busy ? "Saving…" : "Save customer"}</button></>}>
      <form id="till-add-customer" className="grid gap-3 pb-4 sm:grid-cols-2" onSubmit={(e) => { e.preventDefault(); void save(); }}>
        <Field label="Name"><Input autoFocus value={f.name} onChange={set("name")} placeholder="Customer name" /></Field>
        <Field label="Phone"><Input inputMode="tel" value={f.phone} onChange={set("phone")} placeholder="03xx xxxxxxx" /></Field>
        <Field label="Email"><Input type="email" value={f.email} onChange={set("email")} /></Field>
        <Field label="Group"><Select value={f.group_id} onChange={set("group_id")}><option value="">No group</option>{groups.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}</Select></Field>
        <div className="sm:col-span-2"><Field label="Address"><Input value={f.address} onChange={set("address")} /></Field></div>
        {khata ? <div className="sm:col-span-2"><Field label="Opening balance" hint="What they already owe from an older register. A manager's PIN may be asked for."><MoneyInput value={f.opening} onChange={(v) => setF((x) => ({ ...x, opening: v }))} /></Field></div> : null}
      </form>
    </Dialog>
  );
}

interface Imported { created: number; updated: number; openings?: number; error_rows: { line: number; error: string }[] }

export function ImportCustomers({ open, khata, onClose, onDone }: { open: boolean; khata: boolean; onClose: () => void; onDone: () => void }) {
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<Imported | null>(null);
  useEffect(() => { if (open) { setFile(null); setResult(null); } }, [open]);
  const submit = async () => {
    if (!file || busy) return;
    setBusy(true);
    try {
      const data = (await file.text()).replace(/^\uFEFF/, "");
      const r = await api<Imported>("/customers/import", { method: "POST", auth: "pos", body: { data }, timeoutMs: 120_000 });
      setResult(r); onDone();
      toast.success("Import finished", `${r.created} added, ${r.updated} updated`);
    } catch (e) { toast.error("Import failed", errorMessage(e)); }
    finally { setBusy(false); }
  };
  const template = () => { const t = templateTable(khata); downloadCsv("customers-import-template", t.columns, t.rows); };
  return (
    <Dialog open={open} onClose={onClose} title="Import customers" description="A row with a known phone or roll number updates that customer; any other row adds one." size="md" icon={<Upload className="h-6 w-6" />}
      footer={<><Button variant="secondary" onClick={onClose}>{result ? "Close" : "Cancel"}</Button><button type="button" disabled={!file || busy || !!result} onClick={() => void submit()} className="h-11 rounded-[10px] bg-teal-700 px-6 text-sm font-bold text-white hover:bg-teal-800 disabled:opacity-40">{busy ? "Importing…" : "Import"}</button></>}>
      <div className="space-y-3 pb-4">
        <Field label="CSV file"><input type="file" accept=".csv,text/csv" onChange={(e) => { setFile(e.target.files?.[0] ?? null); setResult(null); }} className="w-full text-sm" /></Field>
        <button type="button" onClick={template} className="text-sm font-semibold text-teal-800 underline dark:text-teal-300">Download the template</button>
        {result ? (
          <div role="status" className="rounded-[10px] border border-border p-3 text-sm">
            <p className="font-bold">{result.created} added, {result.updated} updated{result.openings ? `, ${result.openings} opening balances` : ""}</p>
            {result.error_rows.length ? <ul className="mt-1.5 max-h-40 overflow-y-auto text-red-800 dark:text-red-300">{result.error_rows.map((r) => <li key={`${r.line}-${r.error}`}>Row {r.line}: {r.error}</li>)}</ul> : null}
          </div>
        ) : null}
      </div>
    </Dialog>
  );
}
