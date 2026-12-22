"use client";
import { useId, useRef } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "./button";
import { useEscapeLayer } from "./escape-layer";
import { useModalFocus } from "./modal-focus";

interface DialogProps {
  open: boolean;
  onClose: () => void;
  title?: React.ReactNode;
  description?: React.ReactNode;
  children?: React.ReactNode;
  footer?: React.ReactNode;
  size?: "sm" | "md" | "lg" | "xl" | "2xl";
  className?: string;
  /** "navy": the simple till's look (docs/simple-mode/screens), a navy band with an icon chip over the white body. */
  tone?: "default" | "navy";
  /** The icon in the navy band's chip. */
  icon?: React.ReactNode;
}

const sizes = { sm: "max-w-sm", md: "max-w-lg", lg: "max-w-2xl", xl: "max-w-4xl", "2xl": "max-w-6xl" };

export function Dialog({ open, onClose, title, description, children, footer, size = "md", className, tone = "default", icon }: DialogProps) {
  const panel = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const descriptionId = useId();
  useEscapeLayer(open, onClose);
  // Keyboard focus goes into the dialog (a waiter picker with no search box left the keys in the menu search behind
  // it) and back where it was when the dialog closes (modal-focus.ts).
  useModalFocus(open, panel);
  if (!open || typeof document === "undefined") return null;
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/32 p-0 sm:items-center sm:p-4" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div ref={panel} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby={title ? titleId : undefined} aria-describedby={description ? descriptionId : undefined}
        className={cn("animate-in flex max-h-[95vh] w-full flex-col rounded-t-[28px] bg-high shadow-[var(--shadow-pop)] outline-none sm:rounded-[28px]", tone === "navy" ? "overflow-hidden" : "border-t-[3px] border-t-cta", sizes[size], className)}>
        {tone === "navy" && (title || description) ? (
          <div className="flex items-center gap-3.5 bg-pos-bar px-6 py-4 text-white">
            {icon ? <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-white/15 text-white">{icon}</span> : null}
            <div className="min-w-0 flex-1">
              {title ? <h2 id={titleId} className="text-[22px] font-bold leading-7 text-white">{title}</h2> : null}
              {description ? <p id={descriptionId} className="mt-0.5 text-sm leading-snug text-white/75">{description}</p> : null}
            </div>
            <button type="button" onClick={onClose} aria-label="Close" className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-white/15 text-white outline-none transition hover:bg-white/25 focus-visible:ring-2 focus-visible:ring-white"><X className="h-5 w-5" /></button>
          </div>
        ) : (title || description) && (
          <div className="flex items-start justify-between gap-3 px-6 pb-4 pt-6">
            <div>
              {title ? <h2 id={titleId} className="text-2xl leading-8 text-heading">{title}</h2> : null}
              {description ? <p id={descriptionId} className="mt-2 text-sm text-fg-secondary">{description}</p> : null}
            </div>
            <Button variant="ghost" size="icon" className="-mr-2 -mt-1" onClick={onClose} aria-label="Close"><X className="h-5 w-5" /></Button>
          </div>
        )}
        <div className={cn("flex-1 overflow-y-auto px-6 pb-2", tone === "navy" && "pt-5")}>{children}</div>
        {footer ? <div className="flex flex-wrap justify-end gap-2 px-6 pb-6 pt-4">{footer}</div> : null}
      </div>
    </div>,
    document.body,
  );
}

export function ConfirmDialog({ open, onClose, onConfirm, title, description, confirmLabel = "Confirm", destructive, loading }: { open: boolean; onClose: () => void; onConfirm: () => void; title: string; description?: string; confirmLabel?: string; destructive?: boolean; loading?: boolean }) {
  return (
    <Dialog open={open} onClose={onClose} title={title} description={description} size="sm" footer={<>
      <Button variant="secondary" onClick={onClose}>Cancel</Button>
      <Button variant={destructive ? "destructive" : "primary"} onClick={onConfirm} loading={loading}>{confirmLabel}</Button>
    </>} />
  );
}
