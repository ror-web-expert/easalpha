"use client";
import { useEffect, useState } from "react";
import { CheckCircle2, Info, XCircle, X } from "lucide-react";
import { toastDuration, toastTimeLeft, useToastStore, type Toast } from "@/store/toast";
import { cn } from "@/lib/utils";

const LOOK: Record<Toast["variant"], { icon: typeof Info; edge: string; chip: string; button: string }> = {
  error: { icon: XCircle, edge: "bg-red-600", chip: "bg-red-100 text-red-700", button: "bg-red-600 text-white hover:bg-red-700" },
  success: { icon: CheckCircle2, edge: "bg-green-600", chip: "bg-green-100 text-green-700", button: "bg-green-700 text-white hover:bg-green-800" },
  info: { icon: Info, edge: "bg-blue-600", chip: "bg-blue-100 text-blue-700", button: "bg-pos-bar text-white hover:brightness-110" },
};

/**
 * Messages sit in the top right, under the page's bar and near the buttons that raised them (owner's request,
 * 22 Dec 2026: the bottom corner covered the Pay button, and a printer error flashed past before anyone could read it).
 * Each is a white card with its kind's colour down the edge, its icon, a plain title, what to do, the fix as a button
 * when there is one, a bar counting down the time it stays (an error 10 seconds) and the close button. The pointer
 * over a message holds it. The newest is on top.
 */
export function Toaster() {
  const toasts = useToastStore((s) => s.toasts);
  if (!toasts.length) return null;
  return (
    <div className="no-print pointer-events-none fixed right-4 top-20 z-[100] flex w-[min(420px,calc(100vw-32px))] flex-col gap-2.5">
      {[...toasts].reverse().slice(0, 4).map((t) => <ToastCard key={t.id} t={t} />)}
    </div>
  );
}

function ToastCard({ t }: { t: Toast }) {
  const dismiss = useToastStore((s) => s.dismiss);
  const pause = useToastStore((s) => s.pause);
  const resume = useToastStore((s) => s.resume);
  // A card can leave the screen while held: newer messages push it below the four shown, or a tap held it on a touch
  // screen where no pointer ever leaves. Its time runs again then, so it never stays for good (review, 22 Dec 2026).
  useEffect(() => () => useToastStore.getState().resume(t.id), [t.id]);
  // A card drawn again carries on its bar from the time it has left; fixed when drawn, since a later change of the
  // delay would move a running bar.
  const [elapsed] = useState(() => Math.max(0, toastDuration(t) - toastTimeLeft(t.id)));
  const look = LOOK[t.variant];
  const Icon = look.icon;
  return (
    <div role={t.variant === "error" ? "alert" : "status"} onMouseEnter={() => pause(t.id)} onMouseLeave={() => resume(t.id)}
      className="toast-card animate-in pointer-events-auto relative overflow-hidden rounded-2xl border border-border bg-high text-fg shadow-[var(--shadow-pop)]">
      <span aria-hidden className={cn("absolute inset-y-0 left-0 w-1.5", look.edge)} />
      <div className="flex items-start gap-3 py-3.5 pl-5 pr-2">
        <span className={cn("grid h-10 w-10 shrink-0 place-items-center rounded-xl", look.chip)}><Icon className="h-5.5 w-5.5" /></span>
        <div className="min-w-0 flex-1 pt-0.5">
          <div className="text-[15px] font-bold leading-snug">{t.title}</div>
          {t.description ? <div className="mt-1 text-sm leading-snug text-fg-secondary">{t.description}</div> : null}
          {t.action ? (
            <button type="button" className={cn("mt-2.5 inline-flex min-h-10 items-center rounded-xl px-4 text-sm font-bold transition", look.button)} onClick={() => { t.action?.onClick(); dismiss(t.id); }}>{t.action.label}</button>
          ) : null}
        </div>
        <button type="button" onClick={() => dismiss(t.id)} aria-label="Dismiss" title="Close"
          className="grid h-10 w-10 shrink-0 place-items-center rounded-full text-fg-muted transition hover:bg-muted hover:text-fg"><X className="h-5 w-5" /></button>
      </div>
      <span aria-hidden data-testid="toast-countdown" className={cn("toast-countdown absolute bottom-0 left-0 h-1 w-full origin-left opacity-70", look.edge)}
        style={{ animationDuration: `${toastDuration(t)}ms`, animationDelay: elapsed ? `-${elapsed}ms` : undefined }} />
    </div>
  );
}
