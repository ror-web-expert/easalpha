"use client";
import { forwardRef, useEffect, useRef, useState, type ButtonHTMLAttributes, type MouseEvent } from "react";
import { Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * A till action button (A4 of the canteen speed work, 22 Dec 2026). The handler may return a promise: while it runs
 * the button shows a spinner, is marked busy and ignores further taps, so a slow link (a 20 s fetch before the payment
 * page opens) never turns one tap into two actions. A pressed state gives the cashier feedback on the tap itself.
 * Disabled buttons keep their place and explain themselves through `hint` (the tooltip), never by vanishing.
 */
export interface ActionButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, "onClick"> {
  onClick?: (e: MouseEvent<HTMLButtonElement>) => void | Promise<unknown>;
  /** Why the button is disabled, shown as its tooltip. */
  hint?: string;
  /** Busy from outside (a shared `busy` flag), on top of the button's own in-flight state. */
  loading?: boolean;
}

export const ActionButton = forwardRef<HTMLButtonElement, ActionButtonProps>(({ onClick, hint, loading, disabled, className, children, title, type = "button", ...rest }, ref) => {
  const [pending, setPending] = useState(false);
  const inFlight = useRef(false);
  const mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  const busy = pending || !!loading;
  const handle = (e: MouseEvent<HTMLButtonElement>) => {
    if (inFlight.current || busy || disabled || !onClick) return;
    const r = onClick(e);
    if (!r || typeof (r as Promise<unknown>).then !== "function") return;
    inFlight.current = true;
    setPending(true);
    (r as Promise<unknown>).finally(() => { inFlight.current = false; if (mounted.current) setPending(false); });
  };
  return (
    <button ref={ref} type={type} onClick={handle} disabled={disabled || busy} aria-busy={busy || undefined} title={disabled && hint ? hint : title}
      className={cn("inline-flex min-h-12 select-none items-center justify-center gap-1.5 rounded-xl px-4 text-sm font-bold transition hover:brightness-95 active:scale-[0.98] active:brightness-90 disabled:pointer-events-none disabled:opacity-40", className)} {...rest}>
      {busy ? <Loader2 className="h-4 w-4 shrink-0 animate-spin" /> : null}
      {children}
    </button>
  );
});
ActionButton.displayName = "ActionButton";
