"use client";
// Simple mode chrome (docs/FLOWS.md): every simple-mode screen is a full page with its own navy header,
// never a popup. Home, Sell and Orders carry the identity bar with the clock and a bottom bar with the keys (approved
// design, 31 Dec 2026); every other screen carries a back arrow, a title and its own actions on the same band.
import { useEffect, useMemo, useState } from "react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { AlertTriangle, ChevronLeft, Lock, type LucideIcon } from "lucide-react";
import { useDeviceStore } from "@/store/device";
import { useCatalogStore } from "@/store/catalog";
import { useSyncStore } from "@/store/sync";
import { hasPrinter } from "@/lib/print";
import { ORDER_TYPE_LABELS } from "@/lib/pos-rules";
import type { OrderType } from "@/lib/types";
import { formatDateTime, formatTime } from "@/lib/dates";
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

/** The ticking clock of the Home header (01-home.html): time big, the day under it. */
export function useClock() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => { const t = setInterval(() => setNow(new Date()), 10_000); return () => clearInterval(t); }, []);
  return useMemo(() => ({
    time: now.toLocaleTimeString("en-PK", { hour: "numeric", minute: "2-digit" }),
    date: now.toLocaleDateString("en-PK", { weekday: "long", day: "numeric", month: "long", year: "numeric" }),
  }), [now]);
}

/** The simple till's top bar (approved design, 31 Dec 2026): who and where, the clock in the middle, then the person, Online, the printer and Lock. */
export function TillTopBar() {
  const router = useRouter();
  const business = useCatalogStore((s) => s.catalog?.business);
  const branch = useDeviceStore((s) => s.branch);
  const device = useDeviceStore((s) => s.device);
  const session = useDeviceStore((s) => s.session);
  const lock = useDeviceStore((s) => s.lock);
  const online = useSyncStore((s) => s.status !== "offline");
  const waiting = useSyncStore((s) => s.pending);
  // Records the server refused, or a push it refused as a whole: "Online" alone hid them (31 Dec 2026 audit).
  const attention = useSyncStore((s) => s.attention);
  const problem = useSyncStore((s) => (s.status === "online" ? s.lastError : null));
  const settings = useCatalogStore((s) => s.catalog?.business.settings);
  const clock = useClock();
  const pill = "hidden h-[30px] items-center whitespace-nowrap rounded-full px-3 text-xs font-semibold";
  return (
    <>
    <header className="no-print grid h-14 shrink-0 grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-3 bg-pos-bar px-4 text-white">
      <div className="flex min-w-0 items-center gap-2.5">
        <Image src="/brand/logo-mark.svg" alt="EasAlpha" width={32} height={32} priority unoptimized className="h-8 w-8 shrink-0 rounded-[9px]" />
        <div className="min-w-0 leading-tight">
          <div className="truncate text-[15px] font-bold">{business?.name ?? "EasAlpha"}</div>
          <div className="truncate text-[11px] text-white/80">{[branch?.name, device?.name].filter(Boolean).join(" · ")}</div>
        </div>
      </div>
      <div className="text-center leading-tight">
        <div className="text-lg font-bold tabular">{clock.time}</div>
        <div className="hidden text-[11px] text-white/80 md:block">{clock.date}</div>
      </div>
      <div className="flex min-w-0 items-center justify-end gap-2">
        {session?.user?.name ? <span className={cn(pill, "min-w-0 bg-white/16 md:flex")}><span className="truncate">{session.user.name}{session.membership?.role?.name ? ` · ${session.membership.role.name}` : ""}</span></span> : null}
        <span className={cn(pill, "flex gap-1.5", online ? "bg-green-100 text-green-900" : "bg-amber-100 text-amber-900")}><span className={cn("h-[7px] w-[7px] rounded-full", online ? "bg-green-700" : "bg-amber-600")} />{online ? "Online" : "Offline"}{waiting ? ` · ${waiting} to send` : ""}</span>
        {attention || problem ? (
          <Link href="/pos/attention" title={problem ?? "The server refused these records. Open them to fix and send again."} className={cn(pill, "flex gap-1.5 bg-red-100 text-red-900 hover:bg-red-200")}>
            <AlertTriangle className="h-3.5 w-3.5" />{attention ? `${attention} need${attention === 1 ? "s" : ""} attention` : "Sync problem"}
          </Link>
        ) : null}
        {hasPrinter(settings) ? <span className={cn(pill, "bg-teal-100 text-teal-900 xl:flex")}>Printer ready</span> : null}
        <button type="button" aria-label="Lock the till" title="Lock the till" onClick={() => { lock(); router.replace("/pos/pin"); }}
          className="grid h-[max(34px,var(--t-btn))] w-[max(34px,var(--t-btn))] shrink-0 place-items-center rounded-[9px] bg-white/16 hover:bg-white/25"><Lock className="h-4 w-4" /></button>
      </div>
    </header>
    {online ? null : (
      <div role="status" className="no-print shrink-0 bg-amber-100 px-4 py-1 text-center text-xs font-medium text-amber-900">
        No internet. Orders are saved on this till and sent when it is back. New orders from other tills do not show until then.
      </div>
    )}
    </>
  );
}

/** The bottom bar: the keys a cashier uses on this screen, then the shift and what is unpaid. */
export function TillBottomBar({ keys, right }: { keys: [string, string][]; right?: React.ReactNode }) {
  const shift = useCatalogStore((s) => s.shift);
  return (
    <footer className="no-print flex h-7 shrink-0 items-center gap-4 overflow-hidden whitespace-nowrap bg-pos-bar px-3.5 text-[11px] text-white">
      {keys.map(([k, label]) => <span key={k}><b>{k}</b> {label}</span>)}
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

/** Every other simple screen's bar, the same height and colour: back on the left, the title, then the screen's own actions on the right. */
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
