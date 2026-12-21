"use client";
// Simple mode chrome (docs/simple-mode/screens): every simple-mode screen is a full page with its own navy header,
// never a popup. The Home screen carries the identity bar with the clock; every other screen carries a back button,
// a title and its own actions, exactly as the screen designs lay them out.
import { useEffect, useMemo, useState } from "react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { ChevronLeft, Lock } from "lucide-react";
import { useDeviceStore } from "@/store/device";
import { useCatalogStore } from "@/store/catalog";
import { useSyncStore } from "@/store/sync";
import { hasPrinter } from "@/lib/print";
import { ORDER_TYPE_LABELS } from "@/lib/pos-rules";
import type { OrderType } from "@/lib/types";
import { cn } from "@/lib/utils";

/** Soft badge pairs from docs/simple-mode/tokens.css: which colour means what. */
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

/** Preparing is amber and Ready green (tokens.css); anything else open stays quiet. */
export function statusBadge(status: string): { label: string; className: string } {
  if (["ready", "served"].includes(status)) return { label: "Ready", className: "bg-green-100 text-green-800" };
  if (status === "dispatched") return { label: "On the way", className: "bg-teal-100 text-teal-800" };
  if (status === "held") return { label: "Held", className: "bg-slate-200 text-slate-700" };
  if (["paid", "closed"].includes(status)) return { label: "Paid", className: "bg-green-100 text-green-800" };
  return { label: "Preparing", className: "bg-amber-100 text-amber-800" };
}

export function SimplePill({ className, children }: { className?: string; children: React.ReactNode }) {
  return <span className={cn("inline-flex items-center rounded-full px-2.5 py-1 text-[13px] font-semibold", className)}>{children}</span>;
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

/** Home's identity bar: who and where, the clock in the middle, then the person, Online, the printer and Lock. */
export function SimpleHomeHeader() {
  const router = useRouter();
  const business = useCatalogStore((s) => s.catalog?.business);
  const device = useDeviceStore((s) => s.device);
  const session = useDeviceStore((s) => s.session);
  const lock = useDeviceStore((s) => s.lock);
  const online = useSyncStore((s) => s.status !== "offline");
  const settings = useCatalogStore((s) => s.catalog?.business.settings);
  const clock = useClock();
  return (
    <header className="flex flex-wrap items-center gap-4 bg-pos-bar px-6 py-3 text-white">
      <div className="flex items-center gap-3">
        <Image src="/brand/logo-mark.svg" alt="EasAlpha" width={40} height={40} priority unoptimized className="h-10 w-10 rounded-xl" />
        <div>
          <h1 className="text-[17px] font-bold leading-tight text-white">{business?.name ?? "EasAlpha"}</h1>
          <div className="text-[13px] text-white/70">{[device?.name, "EasAlpha"].filter(Boolean).join(" · ")}</div>
        </div>
      </div>
      <div className="min-w-50 flex-1 text-center">
        <div className="text-2xl font-bold leading-tight tabular">{clock.time}</div>
        <div className="text-[13px] text-white/70">{clock.date}</div>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {session?.user?.name ? <SimplePill className="bg-white/15 py-2 font-medium text-white">{session.user.name}{session.membership?.role?.name ? ` · ${session.membership.role.name}` : ""}</SimplePill> : null}
        <SimplePill className={cn("py-2", online ? "bg-green-100 text-green-900" : "bg-amber-100 text-amber-900")}>{online ? "Online" : "Offline"}</SimplePill>
        {hasPrinter(settings) ? <SimplePill className="bg-teal-100 py-2 text-teal-900">Printer ready</SimplePill> : null}
        <button type="button" aria-label="Lock the till" title="Lock the till" onClick={() => { lock(); router.replace("/pos/pin"); }}
          className="grid h-11 w-11 place-items-center rounded-xl bg-white/15 text-white hover:bg-white/25"><Lock className="h-5 w-5" /></button>
      </div>
    </header>
  );
}

/** Every other simple screen's bar: back on the left, the title, then the screen's own actions on the right. */
export function SimpleHeader({ back, backLabel, title, subtitle, right }: { back: string | (() => void); backLabel: string; title: string; subtitle?: React.ReactNode; right?: React.ReactNode }) {
  const router = useRouter();
  return (
    <header className="no-print flex min-h-16 flex-wrap items-center gap-3 bg-pos-bar px-4 py-2 text-white">
      <button type="button" onClick={() => (typeof back === "string" ? router.push(back) : back())}
        className="flex h-11 items-center gap-1 rounded-xl bg-white/15 pl-2 pr-4 text-[15px] font-semibold hover:bg-white/25">
        <ChevronLeft className="h-5 w-5" /> {backLabel}
      </button>
      <div className="min-w-0">
        <h1 className="truncate text-[17px] font-bold leading-tight text-white">{title}</h1>
        {subtitle ? <div className="truncate text-[13px] text-white/70">{subtitle}</div> : null}
      </div>
      <div className="ml-auto flex flex-wrap items-center gap-2">{right}</div>
    </header>
  );
}
