"use client";
import { create } from "zustand";
import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import type { LucideIcon } from "lucide-react";
import { api } from "@/lib/api";
import type { PaymentMethod, SettingKey, SettingsResponse } from "@/lib/types";
import { PageHeader } from "@/components/admin/page";
import { useAction } from "@/components/admin/crud";
import { ReadOnlyNotice, useCanEdit } from "@/components/admin/read-only";
import { Badge, Button, Card, CardBody, CardHeader, CardTitle, Checkbox, Field, Input, Label, Loading, Select, Switch, Textarea } from "@/components/ui";

// SPEC "Settings and multi-outlet": every key in the typed settings store is rendered by type, grouped by screen,
// so a new key on the API shows up here without a screen change. Secrets (pins, tokens) never round-trip: the API
// returns "set" or null and a blank field on save leaves the stored value alone.

export type Control = "switch" | "number" | "money" | "text" | "select" | "payment-method" | "json" | "checkbox-set" | "pin" | "secret";
export interface ControlSpec { control: Control; options?: { value: string; label: string }[] }

const ORDER_TYPES = [
  { value: "dine_in", label: "Dine-in" }, { value: "takeaway", label: "Takeaway" }, { value: "delivery", label: "Delivery" },
];
// ARFAPOS Customer Fields (24 Dec 2026): Gender, Category, Company name, Department and Roll no / Emp ID join EasAlpha's
// four. The till asks the first four today; the rest are stored for it (STORED_ONLY says so under the control).
const CUSTOMER_FIELDS = [
  { value: "name", label: "Name" }, { value: "phone", label: "Phone" }, { value: "email", label: "Email" }, { value: "address", label: "Address" },
  { value: "gender", label: "Gender" }, { value: "category", label: "Category" }, { value: "company_name", label: "Company name" }, { value: "department", label: "Department" }, { value: "roll_no", label: "Roll no / Emp ID" },
];
/** Keys the API stores and shows but nothing reads yet (ARFAPOS Store Settings, 24 Dec 2026): the control says so. */
export const STORED_ONLY = new Set([
  "store.language", "store.address", "pos.customer_fields", "pos.order_behavior.auto_print_order_types", "pos.order_behavior.token_receipt_order_types", "pos.notifications.toasts",
  "pos.kds.history_hours", "pos.addons.enabled", "pos.estimates.enabled", "pos.pending_reminder.look_back_hours", "pos.receipt.print_business_name", "pos.receipt.show_loyalty_points",
  "app.updates.automatic", "tax.pra.enabled", "tax.pra.default_pct_code", "inventory.stock_alerts.out_of_stock", "inventory.stock_alerts.expiry",
  "security.expense_pin.require_expenses", "security.expense_pin.require_reports", "security.order_update_pin",
  "whatsapp.auto_send.dine_in", "whatsapp.auto_send.takeaway", "whatsapp.auto_send.delivery", "whatsapp.auto_send.walk_in",
  "whatsapp.api.business_account_id", "whatsapp.api.phone_number_id", "whatsapp.api.access_token",
]);
const SELECT_OPTIONS: [suffix: string, options: ControlSpec["options"]][] = [
  ["store.language", [{ value: "en", label: "English" }, { value: "id", label: "Bahasa Indonesia" }, { value: "ur", label: "Urdu" }]],
  [".language", [{ value: "en", label: "English" }, { value: "ur", label: "Urdu" }]],
  [".mode", [{ value: "percent", label: "Percent" }, { value: "fixed", label: "Fixed amount" }]],
  [".environment", [{ value: "sandbox", label: "Sandbox" }, { value: "production", label: "Production" }]],
  [".paper", [{ value: "80", label: "80 mm (48 chars)" }, { value: "58", label: "58 mm (32 chars)" }]],
  ["default_order_type", ORDER_TYPES],
  [".terminator", [{ value: "enter", label: "Enter (most scanners)" }, { value: "tab", label: "Tab" }, { value: "none", label: "Nothing (timing only)" }]],
  [".unknown_code", [{ value: "ask", label: "Offer to attach it to a product" }, { value: "ignore", label: "Only show Not found" }]],
  [".scale_value", [{ value: "weight", label: "Weight" }, { value: "price", label: "Price" }]],
  [".simple_mode.size", [{ value: "auto", label: "Auto: larger on a touch screen" }, { value: "compact", label: "Compact: more on the screen" }, { value: "touch", label: "Touch: large buttons" }]],
  [".simple_mode.start", [{ value: "home", label: "Home" }, { value: "menu", label: "Menu" }]],
  [".tile_size", [{ value: "small", label: "Small: more items on the screen" }, { value: "large", label: "Large: a big picture of each item" }]],
];
/** The default payment method before the business's own list loads: the methods every business starts with. The
 *  control lists the business's methods (Raast, or one added from the catalogue) once loaded (S16). */
export const DEFAULT_METHODS: { value: string; label: string }[] = [
  { value: "cash", label: "Cash" }, { value: "card", label: "Card" }, { value: "easypaisa", label: "Easypaisa" }, { value: "jazzcash", label: "JazzCash" }, { value: "bank", label: "Bank transfer" }, { value: "khata", label: "Khata (account)" },
];
/** String keys whose value is a secret the API masks as "set"; shown as a password field like a pin, any length.
 *  Only the keys the API masks: ".token" was here too and caught pos.print_server.token, which the API returns as it
 *  is (tablets read it), so its badge said "not set" after a save and it could not be cleared (29 Dec 2026 review). */
const SECRET_SUFFIXES = [".access_code", ".bearer_token", ".access_token"];

/** Which control a key gets. Pure, so screens stay predictable and the mapping can be tested. */
export function controlFor(key: Pick<SettingKey, "key" | "type">): ControlSpec {
  if (key.type === "boolean") return { control: "switch" };
  if (key.type === "money") return { control: "money" };
  if (key.type === "integer" || key.type === "number") return { control: "number" };
  if (key.type === "pin") return { control: "pin" };
  if (key.type === "json") {
    if (key.key === "pos.customer_fields") return { control: "checkbox-set", options: CUSTOMER_FIELDS };
    if (key.key.endsWith("order_types")) return { control: "checkbox-set", options: ORDER_TYPES };
    return { control: "json" };
  }
  if (key.key.endsWith(".default_payment_method")) return { control: "payment-method", options: DEFAULT_METHODS };
  const match = SELECT_OPTIONS.find(([suffix]) => key.key.endsWith(suffix));
  if (match) return { control: "select", options: match[1] };
  if (SECRET_SUFFIXES.some((s) => key.key.endsWith(s))) return { control: "secret" };
  return { control: "text" };
}

/** Server value -> what the control edits. Pins and secrets start blank; json becomes text; numbers stay number|null. */
export function editValue(key: SettingKey): unknown {
  const c = controlFor(key).control;
  if (c === "pin" || c === "secret") return "";
  if (c === "json") return key.value === null || key.value === undefined ? "" : JSON.stringify(key.value, null, 2);
  if (c === "checkbox-set") return Array.isArray(key.value) ? key.value : [];
  if (c === "switch") return key.value === true;
  if (c === "number") return typeof key.value === "number" ? key.value : key.value === null || key.value === undefined || key.value === "" ? null : Number(key.value);
  // Stored in paisa like every amount, edited in rupees (S11: "above this amount, in paisa: 500000").
  if (c === "money") return key.value === null || key.value === undefined || key.value === "" ? null : Number(key.value) / 100;
  return key.value === null || key.value === undefined ? "" : String(key.value);
}

/** Edited control value -> what PATCH /settings receives. Throws on invalid JSON so the card can show the error. */
export function payloadValue(key: SettingKey, edited: unknown): unknown {
  const c = controlFor(key).control;
  if (c === "json") {
    const text = String(edited ?? "").trim();
    return text === "" ? null : JSON.parse(text);
  }
  if (c === "text" || c === "select" || c === "payment-method") return edited === "" ? null : edited;
  if (c === "money") return edited === null || edited === undefined || edited === "" ? null : Math.round(Number(edited) * 100);
  return edited;
}

/** Keys whose edited value differs from the original. Blank pins and secrets are never a change, so saving a card
 *  with an untouched PIN field leaves the stored PIN alone. */
export function changedValues(original: Record<string, unknown>, edited: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(edited)) {
    if (JSON.stringify(v) !== JSON.stringify(original[k])) out[k] = v;
  }
  return out;
}

export function useSettings() {
  return useQuery({ queryKey: ["settings"], queryFn: () => api<SettingsResponse>("/settings") });
}

function initial(keys: SettingKey[]) {
  return Object.fromEntries(keys.map((k) => [k.key, editValue(k)]));
}

/** One screen: a card of controls with its own Save that PATCHes only the changed keys. */
export function SettingsScreenCard({ screen, keys, className, showReset }: { screen: string; keys: SettingKey[]; className?: string; /** A Reset button beside Save that drops the unsaved edits (the WhatsApp page's header Reset clicks it). */ showReset?: boolean }) {
  const original = useMemo(() => initial(keys), [keys]);
  const [edited, setEdited] = useState<Record<string, unknown>>(original);
  const [jsonErrors, setJsonErrors] = useState<Record<string, string>>({});
  // Re-seed only when the server values for this card change (after our own save, or another admin's), so
  // unsaved edits in other cards are not thrown away by a refetch.
  const signature = JSON.stringify(original);
  useEffect(() => { setEdited(original); setJsonErrors({}); }, [signature]); // eslint-disable-line react-hooks/exhaustive-deps
  const save = useAction<Record<string, unknown>, { version: number }>(["settings"], (values) => api("/settings", { method: "PATCH", body: { values } }), "Settings saved");
  const changes = changedValues(original, edited);
  const dirty = Object.keys(changes).length > 0;
  const set = (k: string, v: unknown) => setEdited((e) => ({ ...e, [k]: v }));
  const onSave = () => {
    const values: Record<string, unknown> = {};
    const errors: Record<string, string> = {};
    for (const k of keys) {
      if (!(k.key in changes)) continue;
      try { values[k.key] = payloadValue(k, changes[k.key]); } catch { errors[k.key] = "Not valid JSON"; }
    }
    setJsonErrors(errors);
    if (Object.keys(errors).length) return;
    save.mutate(values);
  };
  // PATCH /settings needs settings.manage: anyone else sees the values with every control off and no Save (QA of 6 Nov
  // 2026, P6: a manager's Save failed on every settings screen).
  const canEdit = useCanEdit();
  return (
    <Card className={className}>
      <CardHeader>
        <CardTitle>{screen}</CardTitle>
        {canEdit ? (
          <div className="flex items-center gap-1">
            {showReset ? <Button size="sm" variant="ghost" data-settings-reset onClick={() => { setEdited(original); setJsonErrors({}); }} disabled={!dirty}>Reset</Button> : null}
            <Button size="sm" data-settings-save onClick={onSave} loading={save.isPending} disabled={!dirty}>Save</Button>
          </div>
        ) : <Badge variant="neutral">Read only</Badge>}
      </CardHeader>
      <fieldset disabled={!canEdit} className="contents">
        <CardBody className="grid gap-4 sm:grid-cols-2">
          {keys.filter((k) => !k.key.endsWith(".walk_in")).map((k) => <SettingControl key={k.key} setting={k} value={edited[k.key]} onChange={(v) => set(k.key, v)} error={jsonErrors[k.key]} />)}
        </CardBody>
      </fieldset>
    </Card>
  );
}

/** Setting keys are for support staff. Owners see labels only; "Show setting keys" under the page header switches
 *  them on for this visit (review 30 Oct 2026: a row of mono keys under every control read as developer noise). */
export const useSettingKeys = create<{ shown: boolean; toggle: () => void }>((set) => ({ shown: false, toggle: () => set((s) => ({ shown: !s.shown })) }));

export function KeyName({ k }: { k: string }) {
  const shown = useSettingKeys((s) => s.shown);
  return (
    <>
      {STORED_ONLY.has(k) ? <p className="mt-1 text-[11px] text-fg-muted">{k === "pos.customer_fields" ? "Gender, Category, Company name, Department and Roll no / Emp ID are stored; the till asks the first four." : "Stored; not yet used by the till."}</p> : null}
      {shown ? <p className="mt-1 break-all font-mono text-[11px] text-fg-muted">{k}</p> : null}
    </>
  );
}

function SettingControl({ setting, value, onChange, error }: { setting: SettingKey; value: unknown; onChange: (v: unknown) => void; error?: string }) {
  const spec = controlFor(setting);
  const wide = spec.control === "json" || spec.control === "checkbox-set" ? "sm:col-span-2" : undefined;
  switch (spec.control) {
    case "switch":
      return (
        <div className={wide}>
          <Switch checked={value === true} onChange={onChange} label={setting.label} />
          <KeyName k={setting.key} />
        </div>
      );
    case "number":
      return (
        <div>
          <Field label={setting.label}>
            <Input type="number" step={setting.type === "number" ? "any" : 1} value={value === null || value === undefined ? "" : String(value)}
              onChange={(e) => onChange(e.target.value === "" ? null : Number(e.target.value))} />
          </Field>
          <KeyName k={setting.key} />
        </div>
      );
    case "money":
      return (
        <div>
          <Field label={`${setting.label} (Rs)`} hint="In rupees">
            <Input type="number" min={0} step="any" inputMode="decimal" value={value === null || value === undefined ? "" : String(value)}
              onChange={(e) => onChange(e.target.value === "" ? null : Number(e.target.value))} />
          </Field>
          <KeyName k={setting.key} />
        </div>
      );
    case "payment-method":
      return <PaymentMethodControl setting={setting} value={value} onChange={onChange} fallback={spec.options ?? []} />;
    case "select":
      return (
        <div>
          <Field label={setting.label}>
            <Select value={String(value ?? "")} onChange={(e) => onChange(e.target.value)}>
              {spec.options?.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </Select>
          </Field>
          <KeyName k={setting.key} />
        </div>
      );
    case "checkbox-set": {
      const list = Array.isArray(value) ? (value as string[]) : [];
      return (
        <div className={wide}>
          <Label>{setting.label}</Label>
          <div className="flex flex-wrap gap-3">
            {spec.options?.map((o) => (
              <Checkbox key={o.value} label={o.label} checked={list.includes(o.value)}
                onChange={(e) => onChange(e.target.checked ? [...list, o.value] : list.filter((x) => x !== o.value))} />
            ))}
          </div>
          <KeyName k={setting.key} />
        </div>
      );
    }
    case "json":
      return (
        <div className={wide}>
          <Field label={setting.label} error={error}>
            <Textarea className="font-mono text-sm" value={String(value ?? "")} onChange={(e) => onChange(e.target.value)} spellCheck={false} />
          </Field>
          <KeyName k={setting.key} />
        </div>
      );
    case "pin":
      return <PinControl setting={setting} value={value} onChange={onChange} />;
    case "secret": {
      const isSet = setting.value === "set";
      return (
        <div>
          <div className="mb-1 flex items-center gap-2">
            <Label className="mb-0">{setting.label}</Label>
            {isSet ? <Badge variant="success">set</Badge> : <Badge>not set</Badge>}
          </div>
          <Input type="password" autoComplete="new-password" placeholder="Enter a new value" value={String(value ?? "")} onChange={(e) => onChange(e.target.value)} />
          <p className="mt-1 text-xs text-fg-muted">Enter a new value to replace it. Leaving this blank and saving keeps the current one.</p>
          <KeyName k={setting.key} />
        </div>
      );
    }
    default:
      return (
        <div>
          <Field label={setting.label}>
            <Input value={String(value ?? "")} onChange={(e) => onChange(e.target.value)} />
          </Field>
          <KeyName k={setting.key} />
        </div>
      );
  }
}

/** A PIN with its Confirm field (ARFAPOS Expense & Report PIN, Cashier PIN: New, Confirm, PIN Status). The new PIN
 *  only counts as a change once both fields agree, so a half-typed pair never saves; blank keeps the stored PIN. */
function PinControl({ setting, value, onChange }: { setting: SettingKey; value: unknown; onChange: (v: unknown) => void }) {
  const [pin, setPin] = useState("");
  const [confirm, setConfirm] = useState("");
  // A save re-seeds the card with "" for every pin; clear both boxes with it.
  useEffect(() => { if (value === "") { setPin(""); setConfirm(""); } }, [value]);
  const digits = (v: string) => v.replace(/\D/g, "").slice(0, 4);
  const emit = (p: string, c: string) => onChange(p.length === 4 && p === c ? p : "");
  const mismatch = confirm !== "" && confirm !== pin;
  const isSet = setting.value === "set";
  return (
    <div className="sm:col-span-2">
      <div className="mb-1 flex items-center gap-2">
        <Label className="mb-0">{setting.label}</Label>
        <span className="text-xs text-fg-muted">PIN Status:</span>{isSet ? <Badge variant="success">set</Badge> : <Badge>not set</Badge>}
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="New PIN"><Input type="password" autoComplete="new-password" inputMode="numeric" maxLength={4} pattern="[0-9]{4}" placeholder="4 digits" value={pin} onChange={(e) => { const p = digits(e.target.value); setPin(p); emit(p, confirm); }} /></Field>
        <Field label="Confirm PIN" error={mismatch ? "The two PINs do not match" : undefined}><Input type="password" autoComplete="new-password" inputMode="numeric" maxLength={4} pattern="[0-9]{4}" placeholder="Same 4 digits" value={confirm} onChange={(e) => { const c = digits(e.target.value); setConfirm(c); emit(pin, c); }} /></Field>
      </div>
      <p className="mt-1 text-xs text-fg-muted">Enter the new 4-digit PIN twice to replace it. Leaving both blank and saving keeps the current one.</p>
      <KeyName k={setting.key} />
    </div>
  );
}

/** A payment method's kind as people say it: "QR", not "Qr"; khata named as on the till (S13). */
const METHOD_KINDS: Record<string, string> = { cash: "Cash", card: "Card", wallet: "Mobile wallet", bank: "Bank", khata: "Khata (account)", qr: "QR", custom: "Other" };
export const methodKindLabel = (kind: string | null | undefined): string => (kind ? METHOD_KINDS[kind] ?? kind.charAt(0).toUpperCase() + kind.slice(1) : "-");

/** The business's own active payment methods (internal ones aside), the saved code kept even if it went inactive. */
export function paymentMethodOptions(methods: Pick<PaymentMethod, "code" | "name" | "active" | "internal">[] | undefined, current: string, fallback: { value: string; label: string }[]) {
  const live = (methods ?? []).filter((m) => m.active && !m.internal).map((m) => ({ value: m.code, label: m.name }));
  const opts = live.length ? live : fallback;
  return current && !opts.some((o) => o.value === current) ? [...opts, { value: current, label: current }] : opts;
}

function PaymentMethodControl({ setting, value, onChange, fallback }: { setting: SettingKey; value: unknown; onChange: (v: unknown) => void; fallback: { value: string; label: string }[] }) {
  const methods = useQuery({ queryKey: ["payment_methods"], queryFn: () => api<{ data: PaymentMethod[] }>("/payment_methods"), select: (r) => r.data });
  const current = String(value ?? "");
  return (
    <div>
      <Field label={setting.label}>
        <Select value={current} onChange={(e) => onChange(e.target.value)}>
          {paymentMethodOptions(methods.data, current, fallback).map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </Select>
      </Field>
      <KeyName k={setting.key} />
    </div>
  );
}

export function SettingsVersion({ version }: { version: number | undefined }) {
  const { shown, toggle } = useSettingKeys();
  if (version === undefined) return null;
  return (
    <p className="-mt-4 mb-6 flex flex-wrap items-center justify-between gap-2 text-xs text-fg-muted">
      <span>Settings version {version} · tills re-sync when it changes</span>
      <button type="button" className="font-medium underline underline-offset-4 hover:text-fg" onClick={toggle}>{shown ? "Hide setting keys" : "Show setting keys"}</button>
    </p>
  );
}

/** All screens of one SPEC settings group, one card per screen. */
export function SettingsGroupPage({ group, title, description, icon, before, after }: { group: string; title: string; description?: string; icon?: LucideIcon; before?: React.ReactNode; after?: React.ReactNode }) {
  const q = useSettings();
  const g = q.data?.groups[group];
  const canEdit = useCanEdit();
  return (
    <>
      <PageHeader icon={icon} title={title} description={description} />
      {canEdit ? null : <ReadOnlyNotice />}
      <SettingsVersion version={q.data?.version} />
      {q.isLoading ? <Loading /> : (
        <div className="grid gap-4 lg:grid-cols-2">
          {before}
          {g ? Object.entries(g.screens).map(([screen, keys]) => <SettingsScreenCard key={screen} screen={screen} keys={keys} />) : null}
          {after}
        </div>
      )}
    </>
  );
}
