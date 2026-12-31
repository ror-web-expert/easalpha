"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowUpDown, Bell, Check, ChefHat, ChevronLeft, Clock, LayoutGrid, List, Play, Search, Volume2, VolumeX, Wifi, WifiOff } from "lucide-react";
import { api, errorMessage } from "@/lib/api";
import { subscribe } from "@/lib/cable";
import type { BusinessSettings, KitchenOrder, KitchenTicket, Station } from "@/lib/types";
import { formatTime } from "@/lib/dates";
import { bumpItemRequest, bumpRequest, dealParts, doneAtStation, doneHere, kitchenClock, kitchenStage, linesText, type KitchenStage } from "@/lib/kitchen-bump";
import { formatQty } from "@/lib/money";
import { cn, titleCase } from "@/lib/utils";
import { kdsAlerts, kdsTone } from "@/lib/pos-rules";
import { KITCHEN_SOUNDS, kitchenTimer, remindersDue, waitingSince, waitingTone } from "@/lib/kitchen-timer";
import { toneOf } from "@/lib/tones";
import { KitchenGate, useBeep, useKitchenToken } from "@/components/kitchen/auth";
import { useCatalogStore } from "@/store/catalog";
import { useDeviceStore } from "@/store/device";
import { useAuthStore } from "@/store/auth";
import { Badge, Button, Select, orderTypeVariant } from "@/components/ui";
import { toast } from "@/store/toast";
import { useLocalState } from "@/lib/hooks";
import { PushToggle } from "@/components/admin/push-enable";
import { TILL_DEVICE_KINDS, tillHome, useRememberTillScreen } from "@/lib/till-entry";

/**
 * SPEC "KDS Alerts": the three store-wide settings (new-order sound, timeout minutes, red sound) sync to the KDS on the
 * next login or refresh, not live. They are read from the settings this screen already holds at login: the catalog a
 * paired till downloaded, the paired device's business record, or the manager's admin session. A single GET /me when the
 * page loads (a refresh) picks up changes made since; the websocket does not push them.
 */
function useKdsSettings(): BusinessSettings | null {
  const { token } = useKitchenToken();
  const catalogSettings = useCatalogStore((s) => s.catalog?.business.settings);
  const deviceSettings = useDeviceStore((s) => s.business?.settings);
  const adminSettings = useAuthStore((s) => s.session?.business?.settings);
  const [fresh, setFresh] = useState<BusinessSettings | null>(null);
  useEffect(() => {
    if (!token) return;
    api<{ business?: { settings?: BusinessSettings } }>("/me").then((r) => { if (r.business?.settings) setFresh(r.business.settings); }).catch(() => {});
  }, [token]);
  return fresh ?? catalogSettings ?? deviceSettings ?? adminSettings ?? null;
}

/**
 * A till opens the kitchen display from its Home (simple mode) or by its address: it gets a button back to the till
 * (owner's report, 22 Dec 2026). A kitchen screen or a manager's browser has no till to go back to and shows none.
 */
function useTillBack(): { href: string; label: string } | null {
  const fromTill = useDeviceStore((s) => !!s.session && TILL_DEVICE_KINDS.includes(s.device?.kind ?? ""));
  const settings = useCatalogStore((s) => s.catalog?.business.settings) as Record<string, unknown> | undefined;
  const loaded = useCatalogStore((s) => s.loaded);
  // Opened straight from its address the till's saved catalogue is not read yet, and it says whether Home exists.
  useEffect(() => { if (fromTill && !loaded) void useCatalogStore.getState().loadLocal().catch(() => {}); }, [fromTill, loaded]);
  if (!fromTill) return null;
  const href = tillHome(settings);
  return { href, label: href === "/pos/home" ? "Home" : "Back to till" };
}

/** A ready order leaves the board after an hour; it stays open on the till until it is paid or completed. */
const TOOL = "flex h-11 items-center gap-2 rounded-[10px] border border-border-strong bg-high px-3.5 text-sm font-bold hover:bg-muted";
const READY_SHOWN_MS = 60 * 60_000;
const COLUMNS: { stage: KitchenStage; title: string; empty: string; head: string; card: string }[] = [
  { stage: "placed", title: "Placed", empty: "No new orders", head: "bg-orange-100 text-orange-900", card: "border-cta" },
  { stage: "preparing", title: "Preparing", empty: "Nothing being prepared", head: "bg-blue-100 text-blue-900", card: "border-info" },
  { stage: "ready", title: "Ready", empty: "Nothing ready yet", head: "bg-green-100 text-green-900", card: "border-success" },
];
const startedAt = (o: KitchenOrder, now: number) => (o.placed_at ? new Date(o.placed_at).getTime() : now - o.elapsed_seconds * 1000);

/** Timer tone: red once the store timeout passes, amber from half of it, neutral when no timeout is set. */
/** waiting: the card is in Placed, and its reminder minutes colour it too (amber, then red). */
function Timer({ start, elapsed, timeout, waiting }: { start: string | null; elapsed: number; timeout: number | null; waiting?: { since: number; remind: number } }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);
  const base = start ? (now - new Date(start).getTime()) / 1000 : elapsed;
  const late = waiting ? waitingTone((now - waiting.since) / 60_000, waiting.remind) : "normal";
  const byStore = kdsTone(base / 60, timeout);
  const tone = late === "red" || byStore === "red" ? "red" : late === "normal" ? byStore : late;
  return <span className={cn("shrink-0 whitespace-nowrap rounded-md px-2 py-0.5 font-mono text-lg font-bold tabular", tone === "red" ? "bg-danger text-danger-fg" : tone === "warning" ? "bg-warning text-warning-fg" : "bg-muted")}>{kitchenClock(base)}</span>;
}

function Board() {
  const qc = useQueryClient();
  const router = useRouter();
  const back = useTillBack();
  useRememberTillScreen();
  const { token } = useKitchenToken();
  const settings = useKdsSettings();
  const alerts = kdsAlerts(settings);
  const [station, setStation] = useLocalState<string>("easalpha.kds.station", "");
  // The per-device toggle only mutes a sound the store has switched on; it cannot turn one on that the store keeps off.
  const [deviceSound, setDeviceSound] = useLocalState<boolean>("easalpha.kds.sound", true);
  const soundOn = alerts.newOrderSound && deviceSound;
  const [live, setLive] = useState(false);
  const timer = kitchenTimer(settings);
  const beep = useBeep(timer.volume);
  const newTone = settings?.["pos.kds.new_order_tone"];
  const repeat = Number(settings?.["pos.kds.sound_repeat"] ?? 1) || 1;
  const [search, setSearch] = useState("");
  const [oldFirst, setOldFirst] = useLocalState<boolean>("easalpha.kds.old-first", false);
  const [tabbed, setTabbed] = useLocalState<boolean>("easalpha.kds.tabs", false);
  const [tab, setTab] = useState<KitchenStage | "all">("all");
  const seen = useRef<Set<string> | null>(null);
  const turnedRed = useRef<Set<string>>(new Set());
  const redPrimed = useRef(false);
  const stations = useQuery({ queryKey: ["stations"], queryFn: () => api<{ data: Station[] }>("/stations"), select: (r) => r.data });
  const orders = useQuery({ queryKey: ["kitchen_orders", station], queryFn: () => api<{ data: KitchenOrder[]; server_time: string }>("/kitchen/orders", { query: { station_id: station || undefined, include_ready: true } }), refetchInterval: live ? 30_000 : 10_000 });
  const tickets = useQuery({ queryKey: ["kitchen_tickets", station], queryFn: () => api<{ data: KitchenTicket[] }>("/kitchen/tickets", { query: { station_id: station || undefined, limit: 20 } }), refetchInterval: 15_000, select: (r) => r.data.filter((t) => t.kind !== "new" && Date.now() - new Date(t.created_at).getTime() < 30 * 60_000) });
  const refresh = useCallback(() => { qc.invalidateQueries({ queryKey: ["kitchen_orders"] }); qc.invalidateQueries({ queryKey: ["kitchen_tickets"] }); }, [qc]);
  useEffect(() => {
    if (!token) return;
    const sub = subscribe("KitchenChannel", token, () => refresh(), (s) => setLive(s === "open"));
    return () => sub.close();
  }, [token, refresh]);
  // SPEC: a sound when a new order arrives, only while this page is open (the first load is silent).
  useEffect(() => {
    const list = orders.data?.data ?? [];
    if (!seen.current) { seen.current = new Set(list.map((o) => o.id)); return; }
    const fresh = list.filter((o) => !seen.current!.has(o.id));
    if (fresh.length && soundOn) beep(toneOf(newTone, "kitchen_tune"), repeat);
    list.forEach((o) => seen.current!.add(o.id));
  }, [orders.data, soundOn, beep, newTone, repeat]);

  const act = async (path: string, body?: Record<string, unknown>) => {
    try { await api(path, { method: "POST", body }); refresh(); } catch (e) { toast.error("Could not update", errorMessage(e)); }
  };
  // F10: on one station's screen, Bump order readies that station's lines only, and a line's own bump a deal's parts there.
  const bump = (orderId: string) => { const r = bumpRequest(orderId, station); return act(r.path, r.body); };
  const bumpItem = (itemId: string) => { const r = bumpItemRequest(itemId, station); return act(r.path, r.body); };
  const stationName = (id: string | null) => (id ? stations.data?.find((s) => s.id === id)?.name ?? null : null);
  // Newest on top in every column (owner's request, 30 Dec 2026); Ready by when it was ready.
  const board = useMemo(() => {
    const cols: Record<KitchenStage, KitchenOrder[]> = { placed: [], preparing: [], ready: [] };
    for (const o of orders.data?.data ?? []) cols[kitchenStage(o, station)].push(o);
    const placed = (o: KitchenOrder) => o.placed_at ?? o.created_at;
    cols.placed.sort((a, b) => placed(b).localeCompare(placed(a)));
    cols.preparing.sort((a, b) => placed(b).localeCompare(placed(a)));
    cols.ready = cols.ready.filter((o) => !o.ready_at || Date.now() - new Date(o.ready_at).getTime() < READY_SHOWN_MS).sort((a, b) => (b.ready_at ?? placed(b)).localeCompare(a.ready_at ?? placed(a)));
    return cols;
  }, [orders.data, station]);
  /** Still to make: what the header counts and what can turn red. */
  const list = useMemo(() => [...board.placed, ...board.preparing], [board]);
  // A second sound, lower to higher, when an order becomes ready; switching station is not news.
  const readySeen = useRef<{ station: string; ids: Set<string> } | null>(null);
  useEffect(() => {
    if (!orders.data) return;
    const ids = new Set(board.ready.map((o) => o.id));
    const before = readySeen.current;
    readySeen.current = { station, ids };
    const fresh = before?.station === station ? board.ready.filter((o) => !before.ids.has(o.id) && o.kitchen_auto !== "ready") : [];
    if (fresh.length && soundOn) beep(KITCHEN_SOUNDS.ready);
  }, [orders.data, board, station, soundOn, beep]);
  // The kitchen timer (31 Dec 2026): a reminder each time a waiting order passes the reminder time again, and a sound of
  // its own when the server moves one by itself. What is already due when the page opens is not news.
  const reminded = useRef<Map<string, number> | null>(null);
  useEffect(() => {
    if (!orders.data) return;
    const check = () => {
      const first = reminded.current === null;
      const before = reminded.current ?? new Map<string, number>();
      const now = new Map(board.placed.map((o) => [o.id, remindersDue((Date.now() - waitingSince(o)) / 60_000, timer)]));
      reminded.current = now;
      if (!first && deviceSound && timer.reminderSound && [...now].some(([id, n]) => n > (before.get(id) ?? 0))) beep(KITCHEN_SOUNDS.reminder);
    };
    check();
    const t = setInterval(check, 5_000);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the timer is rebuilt each render; its numbers are the news
  }, [orders.data, board, deviceSound, beep, timer.remindMinutes, timer.prepareMinutes, timer.reminderSound]);
  const moved = useRef<Set<string> | null>(null);
  useEffect(() => {
    if (!orders.data) return;
    const now = new Set((orders.data.data ?? []).filter((o) => o.kitchen_auto).map((o) => `${o.id}:${o.kitchen_auto}`));
    const before = moved.current;
    moved.current = now;
    if (before && deviceSound && timer.autoMoveSound && [...now].some((k) => !before.has(k))) beep(KITCHEN_SOUNDS.autoMove);
  }, [orders.data, deviceSound, timer.autoMoveSound, beep]);
  // SPEC: a one-shot sound the first time a card turns red. Cards already red when the page opens do not sound.
  useEffect(() => {
    const timeout = alerts.timeoutMinutes;
    if (timeout === null) return;
    const check = () => {
      const now = Date.now();
      let fresh = 0;
      for (const o of list) {
        if ((now - startedAt(o, now)) / 60_000 < timeout || turnedRed.current.has(o.id)) continue;
        turnedRed.current.add(o.id);
        fresh++;
      }
      if (fresh && redPrimed.current && alerts.redSound) beep([440, 330, 440]);
      redPrimed.current = true;
    };
    check();
    const t = setInterval(check, 5_000);
    return () => clearInterval(t);
  }, [list, alerts.timeoutMinutes, alerts.redSound, beep]);
  const changed = tickets.data ?? [];
  // EASALPHA_POS_SPEC 2.8: search, order and view are this screen's own. The counts above stay the whole kitchen's.
  const shown = useMemo(() => {
    const words = search.trim().toLowerCase().split(/\s+/).filter(Boolean);
    const hit = (o: KitchenOrder) => { const text = [o.label, titleCase(o.order_type), o.table_code ? `table ${o.table_code}` : "", o.waiter_name, ...o.items.map((i) => i.name)].join(" ").toLowerCase(); return words.every((w) => text.includes(w)); };
    const pick = (l: KitchenOrder[]) => { const r = words.length ? l.filter(hit) : l; return oldFirst ? [...r].reverse() : r; };
    return { placed: pick(board.placed), preparing: pick(board.preparing), ready: pick(board.ready) };
  }, [board, search, oldFirst]);
  const card = (o: KitchenOrder, col: (typeof COLUMNS)[number]) => (
          <article key={o.id} className={cn("flex shrink-0 flex-col rounded-xl border-2 bg-card text-fg shadow-sm", col.card)}>
            <header className="flex items-center justify-between gap-2 border-b px-3 py-2">
              <div className="flex flex-wrap items-center gap-2"><span className="text-2xl font-bold">{o.label}</span><Badge variant={orderTypeVariant(o.order_type)}>{titleCase(o.order_type)}</Badge>{o.table_code ? <Badge>Table {o.table_code}</Badge> : null}{o.waiter_name ? <Badge variant="outline" title="Waiter">{o.waiter_name}</Badge> : null}</div>
              {col.stage === "ready" ? <span className="shrink-0 text-sm font-semibold text-success-ink">Ready {o.ready_at ? formatTime(o.ready_at) : ""}</span> : <Timer start={o.placed_at} elapsed={o.elapsed_seconds} timeout={alerts.timeoutMinutes} waiting={col.stage === "placed" ? { since: waitingSince(o), remind: timer.remindMinutes } : undefined} />}
            </header>
            {o.kitchen_auto && col.stage !== "placed" ? <p className="border-b bg-warning-soft px-3 py-1.5 text-sm font-semibold text-warning-ink">Moved automatically: {o.kitchen_auto === "ready" && col.stage === "ready" ? "not marked ready in time" : "nobody pressed Start"}</p> : null}
            <ul className="flex-1 divide-y px-3">
              {o.items.map((i) => {
                // A deal's parts (L3): this station's on its screen, every one with its station on All stations.
                const parts = dealParts(i, station);
                const done = doneHere(i, station);
                return (
                  <li key={i.id} className={cn("flex items-start justify-between gap-2 py-2", done && "opacity-50")}>
                    <div>
                      <div className="text-lg font-semibold leading-tight"><span className="tabular">{Number(i.quantity)} ×</span> {i.name}</div>
                      {parts.length ? (
                        <ul className="text-base" aria-label={`Parts of ${i.name}`}>
                          {parts.map((p, k) => (
                            <li key={k} className={cn("leading-snug", p.ready && "text-fg-muted line-through")}>
                              <span className="tabular">{formatQty(p.quantity)}</span> {p.name}{!station && stationName(p.station_id) ? <span className="text-sm text-fg-secondary"> · {stationName(p.station_id)}</span> : null}
                            </li>
                          ))}
                        </ul>
                      ) : null}
                      {i.modifiers?.length ? <div className="text-base text-fg-secondary">{i.modifiers.map((m) => m.name).join(", ")}</div> : null}
                      {i.notes ? <div className="text-base font-medium text-warning">“{i.notes}”</div> : null}
                    </div>
                    {!done ? <button onClick={() => bumpItem(i.id)} className="grid h-12 w-12 shrink-0 place-items-center rounded-md border hover:bg-success-soft" aria-label={`${i.name} ready`}><Check className="h-5 w-5" /></button> : <Check className="h-5 w-5 text-success" />}
                  </li>
                );
              })}
            </ul>
            {o.notes ? <div className="px-3 pb-2 text-sm italic text-fg-secondary">{o.notes}</div> : null}
            {/* The kitchen's two steps: Start moves it to Preparing, Ready to Ready (a station readies its own lines). */}
            {col.stage === "ready" ? (
              doneAtStation(station, o.status, o.items) ? <p className="px-3 pb-3 text-sm font-semibold text-fg-secondary">Done here, waiting for other stations</p> : null
            ) : (
            <footer className={cn("grid gap-2 p-2", col.stage === "placed" && "grid-cols-2")}>
              {col.stage === "placed" ? <Button variant="secondary" size="lg" className="h-14 text-lg" onClick={() => act(`/kitchen/orders/${o.id}/start`)}><Play className="h-5 w-5" /> Start</Button> : null}
              <Button size="lg" className="h-14 w-full text-lg" onClick={() => bump(o.id)}><Check className="h-6 w-6" /> Ready</Button>
            </footer>
            )}
          </article>
  );
  const inTab = COLUMNS.filter((c) => tab === "all" || tab === c.stage).flatMap((c) => shown[c.stage].map((o) => ({ o, c })));
  const chips = [
    { icon: Bell, text: `Order sound: ${soundOn ? "ON" : "OFF"}` },
    { icon: Clock, text: alerts.timeoutMinutes ? `Timeout: ${alerts.timeoutMinutes} min` : "Timeout: OFF" },
    { icon: Volume2, text: `Alert: ${alerts.timeoutMinutes && alerts.redSound ? "ON" : "OFF"}` },
  ];
  return (
    <div className="flex h-dvh flex-col bg-page text-fg">
      <header className="flex h-14 items-center gap-3 shrink-0 border-b border-white/10 bg-navy px-3 text-white [--heading-color:#fff]">
        {back ? (
          <button type="button" onClick={() => router.push(back.href)} className="flex h-11 shrink-0 items-center gap-1 rounded-xl bg-white/15 pl-2 pr-4 text-[15px] font-semibold text-white hover:bg-white/25">
            <ChevronLeft className="h-5 w-5" /> {back.label}
          </button>
        ) : null}
        <ChefHat className="h-6 w-6 text-brand-orange" />
        <span className="text-lg font-semibold">Kitchen</span>
        <Select className="h-11 w-48 border-white/30 text-base text-white hover:border-white [&>option]:bg-card [&>option]:text-fg" value={station} onChange={(e) => setStation(e.target.value)} aria-label="Station"><option value="">All stations</option>{stations.data?.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Select>
        <span className="text-sm text-white/70">{list.length} to make{alerts.timeoutMinutes ? ` · red after ${alerts.timeoutMinutes} min` : ""}</span>
        <div className="flex-1" />
        <span className={cn("flex items-center gap-1 text-sm", live ? "text-white" : "text-white/60")}>{live ? <Wifi className="h-4 w-4" /> : <WifiOff className="h-4 w-4" />}{live ? "Live" : "Polling"}</span>
        <PushToggle app="kitchen" label="Push" className="hidden md:inline-flex" />
        {alerts.newOrderSound
          ? <Button variant="ghost" size="icon" className="text-white/85 hover:bg-white/10" onClick={() => setDeviceSound(!deviceSound)} aria-label="Sound" title={deviceSound ? "Mute new-order sound on this screen" : "Unmute new-order sound on this screen"}>{deviceSound ? <Volume2 className="h-5 w-5" /> : <VolumeX className="h-5 w-5" />}</Button>
          : <Button variant="ghost" size="icon" className="text-white/85" disabled aria-label="Sound off" title="New-order sound is off in Settings, Point of Sale, KDS Alerts"><VolumeX className="h-5 w-5" /></Button>}
      </header>
      {orders.isError && orders.data ? (
        // The cards stay (a cook still needs them) but nobody should take them for live: the time they are from is shown.
        <div className="flex items-center gap-2 border-b border-white/10 bg-danger-soft px-3 py-2 text-sm font-medium text-danger-ink" role="status">
          <WifiOff className="h-4 w-4 shrink-0" /> Connection lost, showing orders from {formatTime(new Date(orders.dataUpdatedAt).toISOString())}. {errorMessage(orders.error)}
        </div>
      ) : null}
      {changed.length ? (
        <div className="flex gap-2 overflow-x-auto border-b border-white/10 bg-warning-soft px-3 py-2 text-warning-ink">
          {changed.map((t) => <div key={t.id} className={cn("shrink-0 rounded-md border px-3 py-1 text-sm", t.kind === "cancelled" ? "border-danger bg-danger-soft" : "border-warning")}><b className="uppercase">{t.kind}</b> #{t.serial ?? "?"}{t.table_code ? ` · ${t.table_code}` : ""}{t.waiter_name ? ` · ${t.waiter_name}` : ""}: {linesText((t.lines ?? []) as { quantity?: string; name?: string }[])} <span className="text-fg-muted">{formatTime(t.created_at)}</span></div>)}
        </div>
      ) : null}
      <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-border bg-high px-3 py-2">
        <label className="flex h-11 min-w-0 flex-[1_1_220px] items-center gap-2 rounded-[10px] border border-border-strong px-3 text-fg-secondary focus-within:border-teal-700 md:max-w-xs">
          <Search className="h-[18px] w-[18px] shrink-0" />
          <input type="search" value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Search orders" placeholder="Token, table, waiter or item" className="min-w-0 flex-1 bg-transparent text-fg outline-none placeholder:text-fg-secondary" />
        </label>
        <button type="button" onClick={() => setOldFirst(!oldFirst)} title="Change the order of the cards" className={TOOL}><ArrowUpDown className="h-[18px] w-[18px]" />{oldFirst ? "Old to new" : "New to old"}</button>
        <button type="button" onClick={() => setTabbed(!tabbed)} title={tabbed ? "Switch to column view" : "Switch to tab view"} className={cn(TOOL, "border-teal-700 bg-teal-700 text-white hover:bg-teal-800")}>{tabbed ? <LayoutGrid className="h-[18px] w-[18px]" /> : <List className="h-[18px] w-[18px]" />}{tabbed ? "Column view" : "Tab view"}</button>
        <ul aria-label="Alerts" className="ml-auto flex flex-wrap gap-x-4 gap-y-1 text-xs font-semibold text-fg-secondary">{chips.map((c) => <li key={c.text} className="flex items-center gap-1"><c.icon className="h-4 w-4" />{c.text}</li>)}</ul>
      </div>
      {tabbed ? (
        <div className="flex min-h-0 flex-1 flex-col gap-3 p-3">
          <div role="tablist" aria-label="Stage" className="flex flex-wrap gap-2">
            {([["all", "All"], ...COLUMNS.map((c) => [c.stage, c.title] as const)] as const).map(([id, title]) => (
              <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => setTab(id)} className={cn("flex h-12 items-center gap-2 rounded-xl px-4 text-base font-bold", tab === id ? "bg-[#0b1f3a] text-white" : "bg-high text-fg hover:bg-muted")}>
                {title}<span className="rounded-full bg-orange-100 px-2 text-sm text-orange-900 tabular">{id === "all" ? COLUMNS.reduce((n, c) => n + shown[c.stage].length, 0) : shown[id].length}</span>
              </button>
            ))}
          </div>
          <div className="scrollbar-visible grid min-h-0 flex-1 auto-rows-max grid-cols-1 content-start items-start gap-3 overflow-y-auto sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {inTab.map(({ o, c }) => card(o, c))}
            {!inTab.length ? <p className="col-span-full py-10 text-center text-base text-fg-secondary">{orders.isLoading ? "Loading…" : orders.error && !orders.data ? errorMessage(orders.error) : search.trim() ? "No order matches the search" : "No orders here"}</p> : null}
          </div>
        </div>
      ) : (
      <div className="grid min-h-0 flex-1 grid-cols-1 gap-3 overflow-y-auto p-3 md:grid-cols-3 md:overflow-hidden">
        {COLUMNS.map((col) => (
        <section key={col.stage} aria-label={col.title} className="flex min-h-0 flex-col gap-3 rounded-2xl border border-border bg-high p-3">
          <h2 className={cn("flex shrink-0 items-center justify-between rounded-xl px-3 py-2 text-lg font-bold", col.head)}>{col.title}<span className="tabular">{shown[col.stage].length}</span></h2>
          <div className="scrollbar-visible flex min-h-0 flex-1 flex-col gap-3 md:overflow-y-auto">
        {shown[col.stage].map((o) => card(o, col))}
        {!shown[col.stage].length ? <p className="py-10 text-center text-base text-fg-secondary">{orders.isLoading ? "Loading…" : orders.error && !orders.data ? errorMessage(orders.error) : search.trim() ? "No order matches the search" : col.empty}</p> : null}
          </div>
        </section>
        ))}
      </div>
      )}
    </div>
  );
}

export default function KitchenPage() {
  return <KitchenGate title="Kitchen display" theme="light"><Board /></KitchenGate>;
}
