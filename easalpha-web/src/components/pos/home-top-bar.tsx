"use client";
// The dashboard's top bar (spec Part 1, 1.3; reference frame A01; approved 31 Dec 2026). Left: the store avatar with
// the WhatsApp dot, a greeting with a mood line, who is signed in, where, and the version, role, plan and hours chips.
// Centre: the clock with seconds, in the middle of the screen while the icons leave room (owner, 1 Jan 2027). Right: the Online chip and the icon bar, every icon with a tooltip and a plain name.
// The features follow the ArfaPOS reference; the colours stay EasAlpha's (navy band, teal, orange; red only on Log out).
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { BarChart3, Bug, CalendarClock, Database, Headphones, LogOut, MessageSquare, Moon, Printer, RefreshCw, Settings as SettingsIcon, Sun, TrendingUp, type LucideIcon } from "lucide-react";
import { useDeviceStore, usePosCan } from "@/store/device";
import { useCatalogStore } from "@/store/catalog";
import { useSyncStore } from "@/store/sync";
import { useThemeStore } from "@/store/theme";
import { toast } from "@/store/toast";
import { checkPrinter, desktopApp, printJob, row, toastPrintFailed, type PrinterCheck, type PrintLine } from "@/lib/print";
import { api } from "@/lib/api";
import { formatDateTime } from "@/lib/dates";
import { Button, ConfirmDialog, Dialog } from "@/components/ui";
import { initials, OfflineNote, OnlineChip } from "./simple-chrome";
import { cn } from "@/lib/utils";

/** The greeting and its mood line, by the hour of the day (frame A01: "Good night · Winding down for the day"). */
export function greetingFor(d: Date): { word: string; mood: string } {
  const h = d.getHours();
  if (h >= 5 && h < 12) return { word: "Good morning", mood: "Fresh start to the day" };
  if (h >= 12 && h < 17) return { word: "Good afternoon", mood: "Lunch rush is on" };
  if (h >= 17 && h < 22) return { word: "Good evening", mood: "Dinner rush is on" };
  return { word: "Good night", mood: "Winding down for the day" };
}

/** "06:01" (or "06:01:00") as "6:01 am"; anything else as null, so a missing time shows no chip. */
export function hour12(t: string | null | undefined): string | null {
  const m = /^(\d{1,2}):(\d{2})/.exec(t ?? "");
  if (!m || Number(m[1]) > 23) return null;
  const h = Number(m[1]);
  return `${((h + 11) % 12) + 1}:${m[2]} ${h < 12 ? "am" : "pm"}`;
}

/** The dashboard clock, with seconds (1.3 #4). Its own hook: the other screens' clock ticks every 10 s without them. */
function useClockSeconds() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => { const t = setInterval(() => setNow(new Date()), 1000); return () => clearInterval(t); }, []);
  return now;
}

/** A 44 px icon button of the bar: translucent tile, white icon, tooltip, optional count badge or status dot. */
function IconTile({ label, icon: Icon, onClick, href, badge, dot, className }: {
  label: string; icon: LucideIcon; onClick?: () => void; href?: string;
  /** A count at the top right corner: orange for reminders, red for problems. */
  badge?: { count: number; tone: "orange" | "red" } | null;
  /** A small status dot: green = ready, grey = unknown, red = problem. */
  dot?: "green" | "grey" | "red" | null;
  className?: string;
}) {
  const face = (
    <>
      <Icon className="h-[18px] w-[18px]" />
      {badge && badge.count > 0 ? <span className={cn("absolute -right-1 -top-1 grid h-[18px] min-w-[18px] place-items-center rounded-full px-1 text-[10px] font-bold text-white tabular", badge.tone === "red" ? "bg-red-600" : "bg-cta")}>{badge.count > 99 ? "99+" : badge.count}</span> : null}
      {dot ? <span className={cn("absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full ring-2 ring-white", dot === "green" ? "bg-green-400" : dot === "red" ? "bg-red-500" : "bg-slate-400")} /> : null}
    </>
  );
  const cls = cn("relative grid h-11 w-11 shrink-0 place-items-center rounded-[10px] bg-white/16 text-white transition hover:bg-white/25", className);
  return href
    ? <Link href={href} title={label} aria-label={label} className={cls}>{face}</Link>
    : <button type="button" title={label} aria-label={label} onClick={onClick} className={cls}>{face}</button>;
}

const CHIP = "inline-flex items-center whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-semibold";

type Popup = "printer" | "help" | null;

// Settings opens the admin panel's until the upgrade builds the till's own (step 6).
export function HomeTopBar({ openToday, carried, onRefresh, onDailySales, onCash }: {
  /** Orders still open on today's business day: the Log out warning (1.3 #10). */
  openToday: number;
  /** Orders left open on earlier days: the orange badge on the calendar icon (1.3 #6). */
  carried: number;
  onRefresh: () => void;
  onDailySales: () => void;
  /** Daily sales, opened on its Cash tab. */
  onCash: () => void;
}) {
  const router = useRouter();
  const can = usePosCan();
  const business = useCatalogStore((s) => s.catalog?.business);
  const settings = business?.settings;
  const branch = useDeviceStore((s) => s.branch);
  const device = useDeviceStore((s) => s.device);
  const session = useDeviceStore((s) => s.session);
  const lock = useDeviceStore((s) => s.lock);
  const online = useSyncStore((s) => s.status !== "offline");
  const waiting = useSyncStore((s) => s.pending);
  const attention = useSyncStore((s) => s.attention);
  const theme = useThemeStore((s) => s.theme);
  const setTheme = useThemeStore((s) => s.setTheme);
  const now = useClockSeconds();
  const [popup, setPopup] = useState<Popup>(null);
  const [logoutWarn, setLogoutWarn] = useState(false);
  const [testing, setTesting] = useState(false);
  const [printer, setPrinter] = useState<(PrinterCheck & { at: Date }) | null>(null);

  const greeting = greetingFor(now);
  const wa = useQuery({ queryKey: ["whatsapp_status"], enabled: online && !!session, refetchInterval: 5 * 60_000, retry: false, queryFn: () => api<{ connected: boolean }>("/whatsapp/status", { auth: "pos" }) });
  const whatsapp = online && !!wa.data?.connected;
  const version = desktopApp()?.version ?? device?.app_version;
  const hours = [hour12(branch?.business_day_start), hour12(branch?.day_end_time)].filter(Boolean) as string[];
  const role = session?.membership?.role?.name;
  const check = useCallback(async () => setPrinter({ ...(await checkPrinter(settings)), at: new Date() }), [settings]);
  // A failed test slip stays red until the next check, so the dot is never green again without a reason.
  useEffect(() => { void check(); const t = setInterval(() => void check(), 5 * 60_000); return () => clearInterval(t); }, [check]);
  const printerDot = printer?.state === "ready" ? "green" : printer?.state === "problem" ? "red" : "grey";
  const doLock = () => { setLogoutWarn(false); lock(); router.replace("/pos/pin"); };

  // A short slip through the same path receipts take: it proves paper, width and the cutter in one go.
  const testSlip = async () => {
    setTesting(true);
    const lines: PrintLine[] = [
      { text: business?.name ?? "EasAlpha", align: "center", bold: true } as PrintLine,
      { text: "Test slip", align: "center" } as PrintLine,
      ...row("Till", device?.name ?? "-", 32),
      ...row("Time", formatDateTime(new Date().toISOString()), 32),
      { text: "Printing works.", align: "center" } as PrintLine,
    ];
    const r = await printJob({ role: "receipt", lines }, { settings });
    setTesting(false);
    if (r.ok) toast.success(r.via === "browser" ? "Test slip opened in the print window" : "Test slip sent to the printer");
    else {
      setPrinter((p) => p && { ...p, state: "problem", error: r.error ?? "The test slip did not print.", at: new Date() });
      toastPrintFailed("The test slip did not print", r);
    }
  };

  return (
    <>
      <header className="no-print flex shrink-0 flex-wrap items-center gap-x-4 gap-y-2 bg-pos-bar px-4 py-2.5 text-white lg:grid lg:grid-cols-[minmax(0,1fr)_auto_minmax(max-content,1fr)]">
        <div className="flex min-w-0 flex-1 items-center gap-3">
          <span className="relative grid h-12 w-12 shrink-0 place-items-center rounded-xl bg-teal-700 text-[22px] font-bold" aria-hidden="true">
            {initials(business?.name ?? "EasAlpha").slice(0, 1)}
            {whatsapp ? <span title="WhatsApp connected" className="absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full bg-green-400 ring-2 ring-white" /> : null}
          </span>
          <div className="min-w-0 leading-tight">
            <div className="truncate text-xs text-white/80"><span className="font-semibold text-teal-200">{greeting.word}</span> · {greeting.mood}</div>
            <div className="truncate text-xl font-bold leading-tight">{session?.user?.name ?? business?.name ?? "EasAlpha"}</div>
            <div className="truncate text-[13px] text-white/85">{[business?.name, branch?.name, device?.name].filter(Boolean).join(" · ")}</div>
            <div className="mt-1 hidden flex-wrap gap-1.5 md:flex">
              <span className={cn(CHIP, "bg-white/16 text-white/90")}>{/^\d/.test(version ?? "") ? `v${version}` : "Web"}</span>
              {role ? <span className={cn(CHIP, "bg-amber-200 uppercase text-amber-900")}>{role}</span> : null}
              {business?.plan?.name ? <span className={cn(CHIP, "bg-orange-200 text-orange-900")}>{/plan/i.test(business.plan.name) ? business.plan.name : `${business.plan.name} plan`}</span> : null}
              {hours.length === 2 ? <span className={cn(CHIP, "bg-blue-200 text-blue-900")}>{hours[0]} - {hours[1]}</span> : null}
            </div>
          </div>
        </div>
        <div className="text-center leading-tight">
          <div className="text-[28px] font-extrabold tabular" data-testid="clock">{now.toLocaleTimeString("en-PK", { hour: "numeric", minute: "2-digit", second: "2-digit" })}</div>
          <div className="text-xs text-white/80">{now.toLocaleDateString("en-PK", { weekday: "long", day: "numeric", month: "long", year: "numeric" })}</div>
        </div>
        <div className="flex w-full flex-wrap items-center justify-end gap-1 lg:w-auto lg:flex-nowrap">
          <span className="mr-1 flex flex-wrap justify-end gap-1 lg:flex-nowrap"><OnlineChip /></span>
          <IconTile label="Daily sales" icon={TrendingUp} onClick={onDailySales} />
          {can("reports.view_all") || (can("reports.view_branch") && can("finance.view")) ? <IconTile label="Cash analytics" icon={BarChart3} onClick={onCash} /> : null}
          <IconTile label="Refresh" icon={RefreshCw} onClick={onRefresh} />
          <IconTile label={theme === "dark" ? "Light mode" : "Dark mode"} icon={theme === "dark" ? Sun : Moon} onClick={() => setTheme(theme === "dark" ? "light" : "dark")} />
          {can("OFFLINE_ORDERS", "settings.manage") ? <IconTile label="Offline orders" icon={Database} href="/pos/attention" badge={waiting + attention > 0 ? { count: waiting + attention, tone: attention ? "red" : "orange" } : null} /> : null}
          <IconTile label="Pending from earlier days" icon={CalendarClock} href="/pos/orders?show=open" badge={carried > 0 ? { count: carried, tone: "orange" } : null} />
          <IconTile label="Printer status" icon={Printer} onClick={() => setPopup("printer")} dot={printerDot} />
          <IconTile label="Help and support" icon={Headphones} onClick={() => setPopup("help")} className="bg-white text-teal-700 hover:bg-teal-50" />
          {can("settings.manage") ? <IconTile label="Settings" icon={SettingsIcon} href="/admin/settings" /> : null}
          <IconTile label="Log out" icon={LogOut} onClick={() => (openToday > 0 ? setLogoutWarn(true) : doLock())} className="bg-red-700 hover:bg-red-600" />
        </div>
      </header>
      <OfflineNote />

      <Dialog open={popup === "printer"} onClose={() => setPopup(null)} title="Printer status" size="sm"
        footer={<>{desktopApp()?.openPrinterSettings ? <Button variant="secondary" onClick={() => desktopApp()?.openPrinterSettings()}>Printer setup</Button> : null}
          <Button variant="secondary" onClick={() => void check()}>Test</Button>
          <Button onClick={() => void testSlip()} loading={testing} className="bg-teal-700 text-white hover:bg-teal-800">Print test slip</Button></>}>
        <div className="space-y-1.5 text-sm">
          <p className="flex items-center gap-2 font-bold"><span className={cn("h-2.5 w-2.5 rounded-full", printer?.state === "ready" ? "bg-green-600" : printer?.state === "problem" ? "bg-red-600" : "bg-slate-400")} />{printer?.name ?? "Checking…"}</p>
          {printer ? <p className="text-xs text-fg-secondary">{printer.connection}</p> : null}
          {printer?.error ? <p role="alert" className="text-xs font-semibold text-danger">{printer.error}</p> : null}
          {printer?.state === "ready" ? <p className="text-xs text-fg-secondary">Test checks the connection. Print a test slip to be sure the printer is on and has paper.</p> : null}
          {printer?.state === "browser" ? <p className="text-xs text-fg-secondary">For automatic printing and cutting, use the EasAlpha desktop app or set a print server under Settings, Printers.</p> : null}
          {printer ? <p className="text-[11px] text-fg-muted">Last checked {printer.at.toLocaleTimeString("en-PK")}</p> : null}
        </div>
      </Dialog>

      <Dialog open={popup === "help"} onClose={() => setPopup(null)} title="Help and support" size="sm" footer={<Button variant="secondary" onClick={() => setPopup(null)}>Close</Button>}>
        {can("app.admin", "settings.manage") ? (
          <div className="space-y-2">
            {[{ icon: Bug, title: "Report an issue", sub: "Tell the EasAlpha team what went wrong" }, { icon: MessageSquare, title: "My tickets", sub: "See past reports and replies" }].map((x) => (
              <Link key={x.title} href="/admin/support" className="flex w-full items-center gap-3 rounded-lg border p-3 text-left hover:border-teal-700">
                <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-teal-100 text-teal-800"><x.icon className="h-4 w-4" /></span>
                <span><span className="block text-sm font-semibold">{x.title}</span><span className="block text-xs text-fg-secondary">{x.sub}</span></span>
              </Link>
            ))}
          </div>
        ) : <p className="text-sm text-fg-secondary">Ask your manager to report the problem from Help &amp; Support in the admin panel.</p>}
      </Dialog>

      <ConfirmDialog open={logoutWarn} onClose={() => setLogoutWarn(false)} onConfirm={doLock}
        title={`${openToday} ${openToday === 1 ? "order is" : "orders are"} still open today`}
        description="Open orders carry over to the next day until they are completed. Complete them from Orders, or lock the till anyway."
        confirmLabel="Lock anyway" />
    </>
  );
}
