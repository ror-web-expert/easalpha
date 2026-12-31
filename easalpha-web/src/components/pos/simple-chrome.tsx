"use client";
// Simple mode chrome (docs/FLOWS.md): every simple-mode screen is a full page with its own navy header,
// never a popup. The dashboard has its own bar (home-top-bar.tsx); every other screen has the short bar, and all of them the
// bottom bar with the keys (EASALPHA_POS_SPEC 1.3 and 1.4). Pages laid over a screen (payment, sizes) keep SimpleHeader.
import { useEffect } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { AlertTriangle, ArrowLeft, ChevronLeft, Lock, Plus, type LucideIcon } from "lucide-react";
import { useDeviceStore } from "@/store/device";
import { useCatalogStore } from "@/store/catalog";
import { useSyncStore } from "@/store/sync";
import { ORDER_TYPE_LABELS } from "@/lib/pos-rules";
import type { OrderType } from "@/lib/types";
import { formatDateTime, formatTime } from "@/lib/dates";
import { tillKey, useKeyName } from "@/lib/till-keys";
import { cn } from "@/lib/utils";

/** Soft badge pairs from docs/FLOWS.md: which colour means what. */
export const TYPE_BADGE: Record<string, string> = {
  walk_in: "bg-orange-100 text-orange-800",
  dine_in: "bg-blue-100 text-blue-800",
  takeaway: "bg-violet-100 text-violet-800",
  delivery: "bg-teal-100 text-teal-800",
};

export function typeBadgeClass(t: string): string {
  return TYPE_BADGE[t] ?? "bg-slate-200 text-slate-700";
}

export function typeLabel(t: string): string {
  return ORDER_TYPE_LABELS[t as OrderType] ?? t;
}

/** Preparing is amber and Ready green (tokens.css). A finished order reads Paid only when its money is in: one
 *  completed with nothing paid still reads Unpaid. */
export function statusBadge(status: string, paymentStatus?: string | null): { label: string; className: string } {
  if (["ready", "served"].includes(status)) return { label: "Ready", className: "bg-green-100 text-green-800" };
  if (status === "dispatched") return { label: "On the way", className: "bg-teal-100 text-teal-800" };
  if (status === "held") return { label: "Held", className: "bg-slate-200 text-slate-700" };
  if (status === "draft") return { label: "Draft", className: "bg-slate-200 text-slate-700" };
  if (status === "voided") return { label: "Voided", className: "bg-red-100 text-red-800" };
  if (status === "refunded") return { label: "Refunded", className: "bg-rose-100 text-rose-800" };
  if (["paid", "closed"].includes(status)) {
    if (!paymentStatus || paymentStatus === "paid") return { label: "Paid", className: "bg-green-100 text-green-800" };
    if (paymentStatus === "refunded") return { label: "Refunded", className: "bg-rose-100 text-rose-800" };
    if (paymentStatus === "partial") return { label: "Part paid", className: "bg-amber-100 text-amber-800" };
    return { label: "Unpaid", className: "bg-rose-100 text-rose-800" };
  }
  return { label: "Preparing", className: "bg-amber-100 text-amber-800" };
}

/**
 * Up to two initials of a name ("Ali Raza" is "AR"), for the soft round avatars: the first letter or digit of each
 * word, so a word that is only an emoji is skipped rather than split into half a character ("😀 Bilal" is "B").
 */
export function initials(name: string): string {
  return name.trim().split(/\s+/).map((w) => w.match(/[\p{L}\p{N}]/u)?.[0]).filter(Boolean).slice(0, 2).join("").toUpperCase() || "?";
}

const AVATAR_TINTS = ["bg-blue-100 text-blue-800", "bg-amber-100 text-amber-800", "bg-rose-100 text-rose-800", "bg-green-100 text-green-800", "bg-teal-100 text-teal-800", "bg-violet-100 text-violet-800", "bg-orange-100 text-orange-800", "bg-sky-100 text-sky-800"];
/** A person's soft avatar colour, the same on every screen (picked from their id). */
export function avatarTint(key: string): string {
  let h = 0;
  for (let i = 0; i < key.length; i++) h = (h * 31 + key.charCodeAt(i)) >>> 0;
  return AVATAR_TINTS[h % AVATAR_TINTS.length];
}

export function SimplePill({ className, children }: { className?: string; children: React.ReactNode }) {
  return <span className={cn("inline-flex shrink-0 items-center whitespace-nowrap rounded-full px-2.5 py-1 text-[13px] font-semibold", className)}>{children}</span>;
}

/** Online or Offline with what waits to be sent, then a link to anything the server refused ("Online" alone hid those). */
export function OnlineChip() {
  const online = useSyncStore((s) => s.status !== "offline");
  const waiting = useSyncStore((s) => s.pending);
  const attention = useSyncStore((s) => s.attention);
  const problem = useSyncStore((s) => (s.status === "online" ? s.lastError : null));
  return (
    <>
      <span className={cn(CHIP, online ? "bg-green-100 text-green-900" : "bg-amber-100 text-amber-900")}><span className={cn("h-[7px] w-[7px] rounded-full", online ? "bg-green-700" : "bg-amber-600")} />{online ? "Online" : "Offline"}{waiting ? ` · ${waiting} to send` : ""}</span>
      {attention || problem ? (
        <Link href="/pos/attention" title={problem ?? "The server refused these records. Open them to fix and send again."} className={cn(CHIP, "bg-red-100 text-red-900 hover:bg-red-200")}>
          <AlertTriangle className="h-3.5 w-3.5" />{attention ? `${attention} need${attention === 1 ? "s" : ""} attention` : "Sync problem"}
        </Link>
      ) : null}
    </>
  );
}
const CHIP = "flex h-[30px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-3 text-xs font-semibold";

/** Under the top bar while there is no internet: what still works and what does not. */
export function OfflineNote() {
  const online = useSyncStore((s) => s.status !== "offline");
  return online ? null : (
    <div role="status" className="no-print shrink-0 bg-amber-100 px-4 py-1 text-center text-xs font-medium text-amber-900">
      No internet. Orders are saved on this till and sent when it is back. New orders from other tills do not show until then.
    </div>
  );
}

/**
 * The short top bar of every till screen but the dashboard (EASALPHA_POS_SPEC 1.3): back to the dashboard, the screen's
 * name with one line under it, the screen's own buttons, Online, who is signed in, and Lock.
 */
export function TillTopBar({ title, subtitle, action, back }: { title: string; subtitle?: React.ReactNode; action?: React.ReactNode; /** A page opened from Settings goes back there; every other one to the dashboard. */ back?: string }) {
  const router = useRouter();
  const session = useDeviceStore((s) => s.session);
  const lock = useDeviceStore((s) => s.lock);
  const role = session?.membership?.role?.name;
  return (
    <>
      <header className="no-print flex min-h-14 shrink-0 flex-wrap items-center gap-x-3 gap-y-1 bg-pos-bar px-4 py-1.5 text-white">
        <Link href={back ?? "/pos/home"} className="flex h-11 shrink-0 items-center gap-2 rounded-[10px] bg-white/16 px-3 text-sm font-bold text-white hover:bg-white/25"><ArrowLeft className="h-[18px] w-[18px]" />{back ? "Settings" : "Dashboard"}</Link>
        <div className="min-w-0 flex-1 leading-tight">
          <h1 className="truncate text-lg font-bold text-white">{title}</h1>
          {subtitle ? <div className="truncate text-xs text-white/80">{subtitle}</div> : null}
        </div>
        <div className="flex flex-wrap items-center justify-end gap-2">
          {action}
          <OnlineChip />
          {session?.user?.name ? <span className={cn(CHIP, "hidden max-w-56 bg-white/16 md:flex")}><span className="truncate">{session.user.name}{role ? ` · ${role}` : ""}</span></span> : null}
          <button type="button" aria-label="Lock the till" title="Lock the till" onClick={() => { lock(); router.replace("/pos/pin"); }}
            className="grid h-11 w-11 shrink-0 place-items-center rounded-[10px] bg-white/16 hover:bg-white/25"><Lock className="h-[18px] w-[18px]" /></button>
        </div>
      </header>
      <OfflineNote />
    </>
  );
}

/** F1 starts an order, as the bottom bar says; not from behind an open dialog. */
export function useNewOrderKey(enabled = true) {
  const router = useRouter();
  useEffect(() => {
    if (!enabled) return;
    const onKey = (e: KeyboardEvent) => {
      if (tillKey(e) !== "F1") return;
      e.preventDefault();
      if (!document.querySelector('[role="dialog"]')) router.push("/pos");
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [enabled, router]);
}

/** The orange button that starts an order, on the bar of screens where that is the next thing to do. */
export function NewOrderButton() {
  const name = useKeyName();
  return <Link href="/pos" className="flex h-11 shrink-0 items-center gap-2 rounded-[10px] bg-cta px-3.5 text-sm font-bold text-white hover:brightness-110"><Plus className="h-[18px] w-[18px]" />New order ({name("F1")})</Link>;
}

/** The bottom bar: the keys a cashier uses on this screen, then the shift and what is unpaid. */
export function TillBottomBar({ keys, right }: { keys: [string, string][]; right?: React.ReactNode }) {
  const shift = useCatalogStore((s) => s.shift);
  const name = useKeyName();
  return (
    <footer className="no-print flex h-8 shrink-0 items-center gap-4 overflow-hidden whitespace-nowrap bg-pos-bar px-4 text-xs text-white">
      {keys.map(([k, label]) => <span key={k}><b>{name(k)}</b> {label}</span>)}
      <span className="ml-auto">{shift ? `Shift open since ${new Date(shift.opened_at).toDateString() === new Date().toDateString() ? formatTime(shift.opened_at) : formatDateTime(shift.opened_at)}` : "No shift open"}</span>
      {right}
    </footer>
  );
}

/** An empty list: a soft round icon, what is empty, and what to do next. */
export function TillEmpty({ icon: Icon, title, hint }: { icon: LucideIcon; title: string; hint?: string }) {
  return (
    <div className="m-auto flex flex-col items-center gap-1.5 px-6 py-10 text-center">
      <span className="grid h-12 w-12 place-items-center rounded-full bg-fg/8 text-fg-secondary"><Icon className="h-5.5 w-5.5" /></span>
      <div className="text-sm font-semibold text-fg">{title}</div>
      {hint ? <div className="max-w-64 text-xs text-fg-secondary">{hint}</div> : null}
    </div>
  );
}

/** The round arrow beside a screen's title. */
export function BackArrow({ onClick, label, onBand }: { onClick: () => void; label: string; onBand?: boolean }) {
  return <button type="button" onClick={onClick} aria-label={label} title={label} className={cn("grid h-[var(--t-btn)] w-[var(--t-btn)] shrink-0 place-items-center rounded-full", onBand ? "bg-white/16 text-white hover:bg-white/25" : "bg-fg/8 text-fg hover:bg-fg/15")}><ChevronLeft className="h-5 w-5" /></button>;
}

/** The bar of a page laid over a screen (payment, sizes and extras), the same height and colour: back on the left, the title, then the screen's own actions on the right. */
export function SimpleHeader({ back, backLabel, title, subtitle, right, titleId }: { back: string | (() => void); backLabel: string; title: string; subtitle?: React.ReactNode; right?: React.ReactNode; /** Names the full page this header tops (aria-labelledby). */ titleId?: string }) {
  const router = useRouter();
  return (
    <header className="no-print flex min-h-14 shrink-0 flex-wrap items-center gap-3 bg-pos-bar px-4 py-1.5 text-white">
      <BackArrow onBand label={backLabel} onClick={() => (typeof back === "string" ? router.push(back) : back())} />
      <div className="min-w-0">
        <h1 id={titleId} className="truncate text-[15px] font-bold leading-tight text-white">{title}</h1>
        {subtitle ? <div className="truncate text-xs text-white/80">{subtitle}</div> : null}
      </div>
      <div className="ml-auto flex flex-wrap items-center gap-2">{right}</div>
    </header>
  );
}
