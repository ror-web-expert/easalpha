"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Globe, Store } from "lucide-react";
import { api } from "@/lib/api";
import type { Business } from "@/lib/types";
import { formatMoney } from "@/lib/money";
import { useAction } from "@/components/admin/crud";
import { useSettings } from "@/components/admin/settings-screen";
import { SectionHeader } from "@/components/admin/settings-shell";
import { COUNTRIES } from "@/components/site/site-helpers";
import { currencyOptions, isTimeZone, timeZoneOptions, withCountry } from "@/components/admin/store-helpers";
import { Button, Card, CardBody, CardHeader, CardTitle, Field, Input, Loading, Select } from "@/components/ui";
import { useAuthStore } from "@/store/auth";
import { ReadOnly } from "@/components/admin/read-only";

// ARFAPOS Store Settings (24 Dec 2026): Store Profile (Store Name, Primary Phone, Secondary Phone, Store Address) and
// Currency & Region (Country, Currency, Timezone, Preview) are two menu items over the one /business record plus two
// settings keys (store.secondary_phone, store.address). Each has its own Save.

const SECONDARY_PHONE = "store.secondary_phone";
const ADDRESS = "store.address";
interface Profile { name: string; legal_name: string; phone: string; email: string; country: string; currency: string; time_zone: string }

function useProfile() {
  const q = useQuery({ queryKey: ["business"], queryFn: () => api<Business>("/business") });
  const qc = useQueryClient();
  const setSession = useAuthStore((s) => s.setSession);
  const session = useAuthStore((s) => s.session);
  const [b, setB] = useState<Profile>({ name: "", legal_name: "", phone: "", email: "", country: "PK", currency: "PKR", time_zone: "Asia/Karachi" });
  useEffect(() => {
    if (!q.data) return;
    setB({ name: q.data.name, legal_name: q.data.legal_name ?? "", phone: q.data.phone ?? "", email: q.data.email ?? "", country: q.data.country ?? "PK", currency: q.data.currency, time_zone: q.data.time_zone });
  }, [q.data]);
  const save = useAction<{ profile: Profile; values?: Record<string, string | null> }, Business>(["business", "settings", "branches"], async ({ profile, values }) => {
    const biz = await api<Business>("/business", { method: "PATCH", body: profile });
    if (values && Object.keys(values).length) await api("/settings", { method: "PATCH", body: { values } });
    return biz;
  }, "Store settings saved");
  const afterSave = (biz: Business) => { if (session) setSession({ ...session, business: biz }); qc.invalidateQueries({ queryKey: ["me"] }); };
  return { q, b, setB, save, afterSave };
}

function useStoreKey(key: string) {
  const settings = useSettings();
  const k = settings.data?.groups.store?.screens["Store Profile"]?.find((x) => x.key === key);
  return { stored: typeof k?.value === "string" ? k.value : "", loading: settings.isLoading };
}

export function StoreProfileSection() {
  const { q, b, setB, save, afterSave } = useProfile();
  const secondaryKey = useStoreKey(SECONDARY_PHONE);
  const addressKey = useStoreKey(ADDRESS);
  const [secondary, setSecondary] = useState("");
  const [address, setAddress] = useState("");
  useEffect(() => { setSecondary(secondaryKey.stored); }, [secondaryKey.stored]);
  useEffect(() => { setAddress(addressKey.stored); }, [addressKey.stored]);
  const onSave = () => {
    const values: Record<string, string | null> = {};
    if (secondary !== secondaryKey.stored) values[SECONDARY_PHONE] = secondary === "" ? null : secondary;
    if (address !== addressKey.stored) values[ADDRESS] = address === "" ? null : address;
    save.mutate({ profile: b, values }, { onSuccess: afterSave });
  };
  if (q.isLoading) return <Loading />;
  return (
    <ReadOnly>
      <SectionHeader icon={Store} title="Store Profile" description="The business name, phones and address that print on every receipt." actions={<Button onClick={onSave} loading={save.isPending}>Save</Button>} />
      <Card>
        <CardHeader><CardTitle>Store Profile</CardTitle></CardHeader>
        <CardBody className="grid gap-3 sm:grid-cols-2">
          <Field label="Store Name"><Input value={b.name} onChange={(e) => setB({ ...b, name: e.target.value })} /></Field>
          <Field label="Legal name" hint="On tax invoices when it differs from the store name"><Input value={b.legal_name} onChange={(e) => setB({ ...b, legal_name: e.target.value })} /></Field>
          <Field label="Primary Phone" hint="Also the WhatsApp number customers reach"><Input value={b.phone} onChange={(e) => setB({ ...b, phone: e.target.value })} /></Field>
          <Field label="Secondary Phone" hint="Printed on the receipt under the primary number"><Input value={secondary} onChange={(e) => setSecondary(e.target.value)} disabled={secondaryKey.loading} /></Field>
          <Field label="Store Address" className="sm:col-span-2" hint="Stored; the receipt prints the branch address from Store Management"><Input value={address} onChange={(e) => setAddress(e.target.value)} disabled={addressKey.loading} /></Field>
          <Field label="Email" className="sm:col-span-2"><Input value={b.email} onChange={(e) => setB({ ...b, email: e.target.value })} /></Field>
          <p className="text-xs text-fg-muted sm:col-span-2">Plan: {q.data?.plan?.name ?? "trial"} · status {q.data?.status}{q.data?.trial_days_left ? ` · ${q.data.trial_days_left} trial days left` : ""}. Your logo and the receipt design are under <Link href="/admin/settings/branding" className="font-medium text-primary">Branding</Link>.</p>
        </CardBody>
      </Card>
    </ReadOnly>
  );
}

export function CurrencyRegionSection() {
  const { q, b, setB, save, afterSave } = useProfile();
  const zoneError = isTimeZone(b.time_zone) ? undefined : "Pick a time zone from the list, such as Asia/Karachi";
  const zoneChanged = !!q.data && b.time_zone !== q.data.time_zone;
  const listed = COUNTRIES.some((c) => c.code === b.country);
  const [now, setNow] = useState(() => new Date());
  useEffect(() => { const t = setInterval(() => setNow(new Date()), 30_000); return () => clearInterval(t); }, []);
  const clock = (() => { try { return new Intl.DateTimeFormat("en-GB", { dateStyle: "full", timeStyle: "short", timeZone: isTimeZone(b.time_zone) ? b.time_zone : undefined }).format(now); } catch { return "-"; } })();
  if (q.isLoading) return <Loading />;
  return (
    <ReadOnly>
      <SectionHeader icon={Globe} title="Currency & Region" description="The country, currency and clock the business runs on. The business day, receipts and reports follow this time zone."
        actions={<Button onClick={() => save.mutate({ profile: b }, { onSuccess: afterSave })} loading={save.isPending} disabled={!!zoneError} title={zoneError}>Save</Button>} />
      <Card>
        <CardHeader><CardTitle>Currency & Region</CardTitle></CardHeader>
        <CardBody className="grid gap-3 sm:grid-cols-2">
          <Field label="Country" hint="Pakistan is billed in rupees, every other country in dollars">
            <Select value={b.country} onChange={(e) => setB(withCountry(b, e.target.value))}>
              {COUNTRIES.map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}
              {!listed ? <option value={b.country}>{b.country}</option> : null}
            </Select>
          </Field>
          <Field label="Currency" hint="Prices, receipts and reports">
            <Select value={b.currency} onChange={(e) => setB({ ...b, currency: e.target.value })}>{currencyOptions(b.currency).map((c) => <option key={c} value={c}>{c}</option>)}</Select>
          </Field>
          <Field label="Timezone" className="sm:col-span-2" error={zoneError}
            hint={zoneError ? undefined : zoneChanged ? "Branches on the old time zone move with it; a branch set to its own zone keeps it." : "The business day, receipts and reports follow this clock"}>
            <Select value={b.time_zone} onChange={(e) => setB({ ...b, time_zone: e.target.value })}>{timeZoneOptions(b.time_zone).map((z) => <option key={z} value={z}>{z}</option>)}</Select>
          </Field>
          <div className="rounded-xl bg-muted px-4 py-3 text-sm sm:col-span-2">
            <div className="text-xs font-semibold uppercase tracking-wide text-fg-secondary">Preview</div>
            <div className="mt-1 flex flex-wrap gap-x-6 gap-y-1">
              <span>Amount: <span className="font-medium tabular">{formatMoney(1234567, b.currency)}</span></span>
              <span>Now in {b.time_zone}: <span className="font-medium">{clock}</span></span>
              <span>Country: <span className="font-medium">{COUNTRIES.find((c) => c.code === b.country)?.name ?? b.country}</span></span>
            </div>
          </div>
        </CardBody>
      </Card>
    </ReadOnly>
  );
}
