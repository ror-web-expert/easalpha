"use client";
// Settings on the till (EASALPHA_POS_SPEC 1.12): the categories on the left, the 13 "POS & orders" pages beside them,
// one card of rows. What each page holds is in lib/till-settings.ts. Whoever runs the store sees every tab; changing the
// store's settings needs settings.manage, or the PIN of someone who has it (the server checks both). A cashier sees
// what is theirs or this computer's. A page opened from here comes back to its tab (?tab=).
import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronRight, ExternalLink, FolderOpen, Moon, Play, Printer, RefreshCw, RotateCcw, Save, ShieldCheck, Settings as SettingsIcon, Sun, WifiOff } from "lucide-react";
import { api, errorMessage } from "@/lib/api";
import type { PaymentMethod, SettingKey, SettingsResponse } from "@/lib/types";
import { db } from "@/lib/db";
import { moduleOn } from "@/lib/modules";
import { ORDER_TYPE_LABELS, TILL_ORDER_TYPES } from "@/lib/pos-rules";
import { desktopApp, printJob, toastPrintFailed } from "@/lib/print";
import { pullChanges } from "@/lib/sync";
import { playTone, TONES } from "@/lib/tones";
import { assignKey, cleanKeys, KEY_CHOICES, TILL_KEYS, useKeyStore } from "@/lib/till-keys";
import { categoriesFor, needsPin, numberProblem, POS_PAGES, SCOPES, shownValue, type Category, type Scope, type SettingRow, type SettingsPage } from "@/lib/till-settings";
import { cn } from "@/lib/utils";
import { changedValues, controlFor, paymentMethodOptions } from "@/components/admin/settings-screen";
import { TillBottomBar, TillEmpty, TillTopBar, useNewOrderKey } from "@/components/pos/simple-chrome";
import { PinUnlock } from "@/components/pos/pin-unlock";
import { livePin, useSettingsPin } from "@/store/settings-pin";
import { ConfirmDialog, Input, Select, Switch } from "@/components/ui";
import { useAuthStore, type TillArea } from "@/store/auth";
import { useCatalogStore } from "@/store/catalog";
import { useDeviceStore, usePosCan } from "@/store/device";
import { useSyncStore } from "@/store/sync";
import { useThemeStore } from "@/store/theme";
import { toast } from "@/store/toast";

const CARD = "rounded-xl border border-border bg-high";
const TEAL = "flex h-11 items-center justify-center gap-2 rounded-[10px] bg-teal-700 px-4 text-sm font-bold text-white hover:bg-teal-800 disabled:opacity-40";
const PLAIN = "flex h-11 items-center justify-center gap-2 rounded-[10px] border border-border-strong bg-high px-4 text-sm font-bold hover:bg-muted disabled:opacity-40";

function ScopeChip({ scope }: { scope: Scope }) {
  const s = SCOPES[scope];
  return <span title={s.help} className={cn("inline-flex shrink-0 items-center rounded-full px-2 py-0.5 text-[11px] font-bold", s.className)}>{s.label}</span>;
}

function Row({ label, help, scope, htmlFor, problem, children }: { label: string; help: string; scope: Scope; htmlFor?: string; problem?: string | null; children: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-border/70 px-4 py-3 first:border-t-0">
      <div className="min-w-[220px] flex-1">
        <div className="flex flex-wrap items-center gap-2"><label htmlFor={htmlFor} className="text-sm font-bold">{label}</label><ScopeChip scope={scope} /></div>
        <p className="mt-0.5 text-xs text-fg-secondary">{help}</p>
        {problem ? <p role="alert" className="mt-0.5 text-xs font-semibold text-danger">{problem}</p> : null}
      </div>
      <div className="flex shrink-0 items-center gap-2">{children}</div>
    </div>
  );
}

function Control({ row, setting, value, onChange, volume }: { row: SettingRow; setting: SettingKey; value: unknown; onChange: (v: unknown) => void; volume: number }) {
  const spec = controlFor(setting);
  const id = `set-${row.key}`;
  const methods = useQuery({ queryKey: ["till_settings", "methods"], enabled: spec.control === "payment-method", queryFn: () => api<{ data: PaymentMethod[] }>("/payment_methods", { auth: "pos" }).then((r) => r.data) });
  if (row.tone) return (
    <>
      <Select id={id} className="w-56" value={String(value ?? "")} onChange={(e) => { onChange(e.target.value); playTone(e.target.value, { volume }); }}>
        {[...new Set(TONES.map((t) => t.group))].map((g) => <optgroup key={g} label={g}>{TONES.filter((t) => t.group === g).map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</optgroup>)}
      </Select>
      <button type="button" aria-label={`Play ${row.label.toLowerCase()}`} title="Play" onClick={() => playTone(value, { volume })} className="grid h-11 w-11 place-items-center rounded-[10px] bg-teal-100 text-teal-900 hover:bg-teal-200"><Play className="h-[18px] w-[18px]" /></button>
    </>
  );
  switch (spec.control) {
    case "switch": return <span role="group" aria-label={row.label}><Switch checked={value === true} onChange={onChange} /></span>;
    case "number": return <Input id={id} type="number" min={0} step={setting.type === "number" ? "any" : 1} className="w-28 text-right" value={value === null || value === undefined ? "" : String(value)} onChange={(e) => onChange(e.target.value === "" ? null : Number(e.target.value))} />;
    case "select": case "payment-method": {
      const options = spec.control === "select" ? spec.options ?? [] : paymentMethodOptions(methods.data, String(value ?? ""), spec.options ?? []);
      return <Select id={id} className="w-56" value={String(value ?? "")} onChange={(e) => onChange(e.target.value)}>{options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</Select>;
    }
    case "checkbox-set": {
      const list = Array.isArray(value) ? value as string[] : [];
      return <div role="group" aria-label={row.label} className="flex gap-1.5">{TILL_ORDER_TYPES.map((t) => <button key={t} type="button" aria-pressed={list.includes(t)} onClick={() => onChange(list.includes(t) ? list.filter((x) => x !== t) : [...list, t])}
        className={cn("h-10 rounded-full border px-3 text-xs font-bold", list.includes(t) ? "border-[#0b1f3a] bg-[#0b1f3a] text-white" : "border-border-strong bg-high")}>{ORDER_TYPE_LABELS[t]}</button>)}</div>;
    }
    default: return <Input id={id} className="w-72 max-w-full" value={String(value ?? "")} onChange={(e) => onChange(e.target.value === "" ? null : e.target.value)} />;
  }
}

/** Auto-print (2.13): a row for each order type with its two switches, over the two lists the server keeps. */
function AutoPrint({ rows, values, set }: { rows: SettingRow[]; values: Record<string, unknown>; set: (k: string, v: unknown) => void }) {
  return (
    <table className="w-full text-sm" aria-label="Auto-print">
      <thead><tr className="bg-muted text-left text-[11px] font-bold uppercase tracking-wide text-fg-secondary"><th scope="col" className="px-4 py-2.5">Order type</th>{rows.map((r) => <th key={r.key} scope="col" className="px-4 py-2.5">{r.label}<span className="block font-normal normal-case tracking-normal">{r.help}</span></th>)}</tr></thead>
      <tbody>{TILL_ORDER_TYPES.map((t) => (
        <tr key={t} className="border-t border-border/70"><th scope="row" className="px-4 py-3 text-left"><span className="flex items-center gap-2">{ORDER_TYPE_LABELS[t]}<ScopeChip scope="store" /></span></th>
          {rows.map((r) => {
            const list = Array.isArray(values[r.key]) ? values[r.key] as string[] : [];
            return <td key={r.key} className="px-4 py-3"><span role="group" aria-label={`${r.label} on ${ORDER_TYPE_LABELS[t]}`}><Switch checked={list.includes(t)} onChange={(on) => set(r.key, TILL_ORDER_TYPES.filter((x) => (x === t ? on : list.includes(x))))} /></span></td>;
          })}</tr>
      ))}</tbody>
    </table>
  );
}

function Appearance() {
  const theme = useThemeStore((s) => s.theme);
  const setTheme = useThemeStore((s) => s.setTheme);
  return (
    <div role="group" aria-label="Color scheme" className="grid gap-3 p-4 sm:grid-cols-2">
      {([["light", "Light", Sun], ["dark", "Dark", Moon]] as const).map(([v, label, Icon]) => (
        <button key={v} type="button" aria-pressed={theme === v} onClick={() => setTheme(v)} className={cn("flex min-h-20 items-center gap-3 rounded-xl border-2 px-4 text-left text-base font-bold", theme === v ? "border-teal-700" : "border-border hover:border-teal-700")}>
          <Icon className="h-6 w-6 text-teal-700 dark:text-teal-300" />{label}{theme === v ? <span className="ml-auto text-xs font-semibold text-teal-700 dark:text-teal-300">In use</span> : null}
        </button>
      ))}
    </div>
  );
}

function Keys() {
  const map = useKeyStore((s) => s.map);
  const save = useKeyStore((s) => s.save);
  const load = useKeyStore((s) => s.load);
  const member = useDeviceStore((s) => s.session?.membership?.id ?? null);
  useEffect(() => load(member), [load, member]);
  return (
    <>
      {TILL_KEYS.map(([k, what]) => (
        <Row key={k} label={what} help={map[k] === k ? "The standard key" : `The standard key is ${k}`} scope="me" htmlFor={`key-${k}`}>
          <Select id={`key-${k}`} className="w-32" value={map[k]} onChange={(e) => { save(assignKey(map, k, e.target.value)); toast.success("Key changed", `${what}: ${e.target.value}`); }}>
            {KEY_CHOICES.map((c) => <option key={c} value={c}>{c}</option>)}
          </Select>
        </Row>
      ))}
      <div className="flex flex-wrap items-center gap-3 border-t border-border px-4 py-3">
        <p className="min-w-0 flex-1 text-xs text-fg-secondary">Saved at once, for your login on this computer. Choosing a key another action has swaps the two.</p>
        <button type="button" className={PLAIN} onClick={() => save(cleanKeys(null))}><RotateCcw className="h-4 w-4" />Standard keys</button>
      </div>
    </>
  );
}

function Updates() {
  const app = desktopApp();
  const web = useQuery({ queryKey: ["till_web_version"], queryFn: () => fetch("/version", { cache: "no-store" }).then((r) => (r.ok ? r.json() as Promise<{ version?: string; sha?: string }> : null)).catch(() => null) });
  return (
    <>
      <Row label="Till" help="The till updates by itself when it is opened with the internet on." scope="device"><span className="font-bold tabular">{String(web.data?.version ?? web.data?.sha ?? "-").slice(0, 12)}</span></Row>
      <Row label="Desktop app" help={app ? "It downloads a new version by itself and installs it when the app is closed." : "This till runs in a browser. The desktop app cuts the paper and opens the drawer."} scope="device">
        {app ? <span className="font-bold tabular">{app.version}</span> : <a href="/download" target="_blank" rel="noreferrer" className={PLAIN}>Download<ExternalLink className="h-4 w-4" /></a>}
      </Row>
      <div className="flex justify-end border-t border-border px-4 py-3"><button type="button" className={TEAL} onClick={() => window.location.reload()}><RefreshCw className="h-4 w-4" />Load the latest till</button></div>
    </>
  );
}

function Backup() {
  const router = useRouter();
  const pending = useSyncStore((s) => s.pending);
  const attention = useSyncStore((s) => s.attention);
  const app = desktopApp();
  const cached = useQuery({ queryKey: ["till_cached_orders"], queryFn: () => db.orders.count().catch(() => 0) });
  const info = useQuery({ queryKey: ["till_backup_info"], enabled: !!app?.backupInfo, queryFn: () => app!.backupInfo!() });
  return (
    <>
      <Row label="Orders not sent yet" help="Kept on this till and sent by themselves when the internet is back." scope="device"><span className="font-bold tabular">{pending ? `${pending} waiting` : "None"}</span></Row>
      <Row label="Need attention" help="Records the server refused. Open them to fix and send again." scope="device"><span className="font-bold tabular">{attention || "None"}</span><button type="button" className={PLAIN} onClick={() => router.push("/pos/attention")}>Open</button></Row>
      <Row label="Orders kept on this till" help="A copy, so the till can show and print them without the internet." scope="device"><span className="font-bold tabular">{cached.data ?? "-"}</span></Row>
      <Row label="Backup file" help={app?.backupInfo ? `A copy of unsent orders and each closed shift, kept ${info.data?.keepDays ?? 7} days on this computer.` : "The desktop app (0.7.0 or later) also keeps a copy in a file on the computer."} scope="device">
        {info.data ? <span className="font-bold tabular">{info.data.files} files</span> : null}
        {app?.openBackupFolder ? <button type="button" className={PLAIN} onClick={() => app.openBackupFolder!()}><FolderOpen className="h-4 w-4" />Open folder</button> : null}
      </Row>
    </>
  );
}

const flat = (r: SettingsResponse | undefined): Map<string, SettingKey> => new Map(Object.values(r?.groups ?? {}).flatMap((g) => Object.values(g.screens).flat()).map((k) => [k.key, k]));

export default function TillSettingsPage() {
  useNewOrderKey();
  const router = useRouter();
  const qc = useQueryClient();
  const can = usePosCan();
  const session = useDeviceStore((s) => s.session);
  const settings = useCatalogStore((s) => s.catalog?.business.settings);
  const offline = useSyncStore((s) => s.status === "offline");
  const manages = can("settings.manage");
  const list = categoriesFor(can);
  const seesStore = can("settings.manage", "app.admin");
  const pin = livePin(useSettingsPin());
  const [asking, setAsking] = useState<null | (() => void)>(null); // what to do once the PIN is right
  const mayChange = manages || !!pin;
  const [cat, setCat] = useState<string | null>(null);
  const [page, setPage] = useState(POS_PAGES[0].id);
  const category = list.find((c) => c.id === cat) ?? list.find((c) => c.id === "pos") ?? list.find((c) => !c.href);
  const inPos = category?.id === "pos";
  // Back from a page this screen opened: its tab again, and the PIN still good. From anywhere else, both start afresh.
  useEffect(() => {
    const tab = new URLSearchParams(window.location.search).get("tab");
    if (!tab) { useSettingsPin.getState().clear(); return; }
    const [c, p] = tab.split(".");
    setCat(c);
    if (p && POS_PAGES.some((x) => x.id === p)) setPage(p);
  }, []);
  // The PIN ends by itself: the switches close again in front of the person.
  const [, tick] = useState(0);
  const endsAt = useSettingsPin((s) => s.expiresAt);
  useEffect(() => {
    if (!endsAt) return;
    const t = setTimeout(() => tick((n) => n + 1), Math.max(0, endsAt - Date.now()) + 50);
    return () => clearTimeout(t);
  }, [endsAt]);
  const view: SettingsPage | Category | undefined = inPos ? POS_PAGES.find((p) => p.id === page) : category;
  const stored = !!view?.rows?.length;
  const q = useQuery({ queryKey: ["till_settings"], enabled: seesStore && !offline, queryFn: () => api<SettingsResponse>("/settings", { auth: "pos" }) });
  const keys = useMemo(() => flat(q.data), [q.data]);
  const saved = useMemo(() => {
    const raw = Object.fromEntries([...keys].map(([k, v]) => [k, v.value]));
    return Object.fromEntries((view?.rows ?? []).filter((r) => keys.has(r.key)).map((r) => [r.key, shownValue(r, raw)]));
  }, [keys, view]);
  const volume = Number(keys.get("pos.kds.volume")?.value ?? 60);
  const [edited, setEdited] = useState<Record<string, unknown>>({});
  const [busy, setBusy] = useState(false);
  const [leaving, setLeaving] = useState<(() => void) | null>(null);
  const values = { ...saved, ...edited };
  const changes = changedValues(saved, edited);
  const count = Object.keys(changes).length;
  const problem = Object.entries(changes).some(([k, v]) => keys.get(k)?.type !== "string" && typeof v === "number" && numberProblem(k, v));
  const set = (k: string, v: unknown) => setEdited((e) => ({ ...e, [k]: v }));
  /** Unsaved changes are never dropped without a word. */
  const go = (fn: () => void) => { if (count) setLeaving(() => fn); else fn(); };

  const save = useCallback(async () => {
    if (!count || busy || problem || !mayChange) return;
    setBusy(true);
    try {
      await api("/settings", { method: "PATCH", auth: "pos", bearer: manages ? undefined : pin?.access_token, body: { values: changes } });
      await qc.invalidateQueries({ queryKey: ["till_settings"] });
      setEdited({});
      toast.success("Settings saved");
      void pullChanges().catch(() => undefined); // this till uses them at once; the others at their next sync
    } catch (e) { toast.error("Could not save the settings", errorMessage(e)); }
    finally { setBusy(false); }
  }, [count, busy, problem, changes, qc, mayChange, manages, pin]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") { e.preventDefault(); void save(); } };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [save]);

  const here = `/pos/settings?tab=${inPos ? `pos.${page}` : category?.id ?? "pos"}`;
  const openPage = (href: string, area?: TillArea) => {
    if (!area) { router.push(`${href}?from=settings`); return; }
    const enter = () => {
      const p = livePin(useSettingsPin.getState());
      if (needsPin({ area }, can) && p) useAuthStore.getState().enterFromTill(p, { area, expiresAt: useSettingsPin.getState().expiresAt, back: here });
      else if (session) useAuthStore.getState().enterFromTill(session, { area, expiresAt: null, back: here });
      router.push(href);
    };
    if (needsPin({ area }, can) && !livePin(useSettingsPin.getState())) setAsking(() => enter); else enter();
  };
  const pick = (c: Category) => go(() => { setEdited({}); if (c.href) openPage(c.href, c.area); else setCat(c.id); });
  const testPrint = async () => {
    const receipt = values["pos.receipt.footer"];
    const res = await printJob({ role: "receipt", lines: [{ text: "TEST PRINT", align: "center", bold: true }, { text: String(receipt ?? ""), align: "center" }, { feed: 3 }, { cut: true }] }, { settings });
    if (res.ok) toast.success("Test sent to the printer"); else toastPrintFailed("Could not print the test", res);
  };
  const off = !!category?.module && !moduleOn(settings, category.module as Parameters<typeof moduleOn>[1]);
  const scope: Scope = category?.scope ?? "store";
  const link = inPos ? (view as SettingsPage | undefined)?.link : undefined;
  const panel = inPos ? (view as SettingsPage | undefined)?.panel : undefined;
  const note = inPos ? (view as SettingsPage | undefined)?.note : undefined;

  return (
    <div className="flex h-dvh flex-col bg-page text-sm text-fg">
      <TillTopBar title="Settings" subtitle="Customize your till" />
      <div className="flex min-h-0 flex-1">
        <nav aria-label="Categories" className="scrollbar-visible w-16 shrink-0 overflow-y-auto border-r border-border bg-high p-2 lg:w-64">
          {list.map((c) => (
            <button key={c.id} type="button" onClick={() => pick(c)} title={c.label} aria-label={c.label} aria-current={category?.id === c.id ? "page" : undefined}
              className={cn("mb-1 flex min-h-12 w-full items-center gap-2.5 rounded-[10px] px-2 py-1.5 text-left", category?.id === c.id ? "bg-teal-100 text-teal-950" : "hover:bg-muted")}>
              <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-teal-100 text-teal-800"><c.icon className="h-[18px] w-[18px]" /></span>
              <span className="hidden min-w-0 flex-1 lg:block"><span className="block truncate font-bold">{c.label}</span><span className={cn("block truncate text-xs", category?.id === c.id ? "text-teal-900" : "text-fg-secondary")}>{c.help}</span></span>
              {c.href ? <ChevronRight className="hidden h-4 w-4 shrink-0 text-fg-secondary lg:block" /> : null}
            </button>
          ))}
        </nav>
        {inPos ? (
          <nav aria-label="POS & orders" className="scrollbar-visible w-14 shrink-0 overflow-y-auto border-r border-border p-1.5 md:w-52">
            {POS_PAGES.map((p) => (
              <button key={p.id} type="button" title={p.label} aria-label={p.label} aria-current={page === p.id ? "page" : undefined} onClick={() => go(() => { setEdited({}); setPage(p.id); })}
                className={cn("mb-0.5 flex h-11 w-full items-center gap-2 rounded-[10px] px-2.5 text-left font-semibold", page === p.id ? "bg-[#0b1f3a] text-white" : "hover:bg-muted")}>
                <p.icon className="h-[18px] w-[18px] shrink-0" /><span className="hidden truncate md:block">{p.label}</span>
              </button>
            ))}
          </nav>
        ) : null}
        <main className="scrollbar-visible min-w-0 flex-1 overflow-y-auto p-4">
          {!view ? <TillEmpty icon={SettingsIcon} title="Nothing to set here" /> : (
            <div className="mx-auto flex max-w-[960px] flex-col gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-xl font-extrabold">{view.label}</h2><ScopeChip scope={scope} />
                <span className="w-full text-fg-secondary sm:w-auto">{view.help}</span>
                <button type="button" aria-label="Refresh the settings" title="Refresh" onClick={() => void q.refetch()} className="ml-auto grid h-11 w-11 place-items-center rounded-[10px] border border-border-strong bg-high hover:bg-muted"><RefreshCw className={cn("h-[18px] w-[18px]", q.isFetching && "animate-spin")} /></button>
              </div>
              <ul aria-label="Who a setting applies to" className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-fg-secondary">
                {(Object.keys(SCOPES) as Scope[]).map((s) => <li key={s} className="flex items-center gap-1.5"><ScopeChip scope={s} />{SCOPES[s].help}</li>)}
              </ul>
              {stored && offline ? <div className={CARD}><TillEmpty icon={WifiOff} title="These settings need the internet" hint="The till keeps working with the settings it has." /></div>
                : stored && q.isError ? <div className={CARD}><TillEmpty icon={SettingsIcon} title="Could not load the settings" hint={errorMessage(q.error)} /></div>
                : stored && !q.data ? <p className="py-10 text-center text-fg-secondary">Loading settings…</p> : (
                <>
                {stored && !mayChange ? (
                  <div role="note" className="flex flex-wrap items-center gap-3 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-amber-950">
                    <ShieldCheck className="h-5 w-5 shrink-0" /><span className="min-w-0 flex-1">You can see these settings. Changing them takes the owner&apos;s PIN.</span>
                    <button type="button" className={TEAL} onClick={() => setAsking(() => () => undefined)}>Enter PIN</button>
                  </div>
                ) : null}
                <section aria-label={view.label} className={cn(CARD, "overflow-hidden")}>
                <fieldset disabled={stored && !mayChange} className={cn("min-w-0", stored && !mayChange && "[&_button]:cursor-not-allowed [&_button]:opacity-60 [&_select]:opacity-60 [&_input]:opacity-60")}>
                  {category?.id === "appearance" ? <Appearance /> : category?.id === "keys" ? <Keys /> : category?.id === "updates" ? <Updates /> : category?.id === "backup" ? <Backup />
                    : panel === "auto-print" ? <div className="overflow-x-auto"><AutoPrint rows={view.rows ?? []} values={values} set={set} /></div>
                    : (view.rows ?? []).map((r) => {
                      const k = keys.get(r.key);
                      return k ? <Row key={r.key} label={r.label} help={r.help} scope="store" htmlFor={controlFor(k).control === "switch" ? undefined : `set-${r.key}`} problem={r.key in changes && k.type !== "string" ? numberProblem(r.key, values[r.key]) : null}><Control row={r} setting={k} value={values[r.key]} onChange={(v) => set(r.key, v)} volume={volume} /></Row> : null;
                    })}
                  {category?.id === "mobile" ? <Row label="Set up a waiter's tablet" help={`Open ${typeof window === "undefined" ? "" : window.location.host}/pos/pair in the tablet's browser, type the pairing code from Settings, Devices, then add it to the home screen.`} scope="store"><button type="button" className={PLAIN} onClick={() => void navigator.clipboard?.writeText(`${window.location.origin}/pos/pair`).then(() => toast.success("Link copied"))}>Copy link</button></Row> : null}
                  {off ? <p className="border-t border-border/70 px-4 py-3 font-semibold text-fg-secondary">Customer accounts are switched off for this store (Settings, Modules), so these do nothing yet.</p> : null}
                </fieldset>
                  {note ? <p className="px-4 py-4 text-fg-secondary">{note}</p> : null}
                  {link || panel === "test-print" ? (
                    <div className="flex flex-wrap gap-2 border-t border-border/70 px-4 py-3 first:border-t-0">
                      {link ? <button type="button" className={PLAIN} onClick={() => go(() => openPage(link.href, link.area))}>{link.label}<ChevronRight className="h-4 w-4" /></button> : null}
                      {panel === "test-print" ? <button type="button" className={PLAIN} onClick={() => void testPrint()}><Printer className="h-4 w-4" />Test print</button> : null}
                    </div>
                  ) : null}
                  {stored ? (
                    <footer className="flex flex-wrap items-center gap-3 border-t border-border bg-muted px-4 py-3">
                      <span role="status" className="flex-1 text-fg-secondary">{count ? `${count} ${count === 1 ? "change" : "changes"} not saved` : "All changes saved"}</span>
                      {count ? <button type="button" className={PLAIN} onClick={() => setEdited({})}>Undo changes</button> : null}
                      <button type="button" className={TEAL} disabled={!count || busy || problem || !mayChange} onClick={() => void save()}><Save className="h-4 w-4" />{busy ? "Saving…" : "Save changes"}</button>
                    </footer>
                  ) : null}
                </section>
                </>
              )}
            </div>
          )}
        </main>
      </div>
      <TillBottomBar keys={[["F1", "New order"], ["Ctrl+S", "Save changes"]]} />
      <PinUnlock area={asking ? "settings" : null} onClose={() => setAsking(null)}
        onUnlocked={(s, expiresAt) => { useSettingsPin.getState().open(s, expiresAt); const next = asking; setAsking(null); next?.(); }} />
      <ConfirmDialog open={!!leaving} onClose={() => setLeaving(null)} title="Leave without saving?" description={`${count} ${count === 1 ? "change is" : "changes are"} not saved.`} confirmLabel="Leave" onConfirm={() => { const fn = leaving; setLeaving(null); setEdited({}); fn?.(); }} />
    </div>
  );
}
