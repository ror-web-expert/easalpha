"use client";
import { useId, useRef } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";
import { useEscapeLayer } from "./escape-layer";
import { useModalFocus } from "./modal-focus";

interface SheetProps {
  open: boolean;
  onClose: () => void;
  title?: React.ReactNode;
  description?: React.ReactNode;
  children?: React.ReactNode;
  footer?: React.ReactNode;
  side?: "right" | "bottom";
  className?: string;
  /** CSS variables for the panel: the storefront puts the restaurant's colour in --band and --cta. */
  style?: React.CSSProperties;
  /** The icon in the navy band's chip. */
  icon?: React.ReactNode;
}

export function Sheet({ open, onClose, title, description, children, footer, side = "right", className, style, icon }: SheetProps) {
  const panel = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const descriptionId = useId();
  // Escape closes only the newest dialog or sheet (escape-layer.ts); the focus goes in and comes back as for a Dialog
  // (modal-focus.ts), and a screen reader names the sheet by its title (review of 22 Dec 2026).
  useEscapeLayer(open, onClose);
  useModalFocus(open, panel);
  if (!open || typeof document === "undefined") return null;
  return createPortal(
    <div className="fixed inset-0 z-50 bg-black/32" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div
        ref={panel}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby={title ? titleId : undefined}
        aria-describedby={description ? descriptionId : undefined}
        style={style}
        className={cn(
          "animate-in absolute flex flex-col overflow-hidden bg-page shadow-[var(--shadow-pop)] outline-none",
          side === "right" ? "right-0 top-0 h-full w-full max-w-xl sm:rounded-l-2xl" : "bottom-0 left-0 right-0 max-h-[90vh] rounded-t-[28px]",
          className,
        )}
      >
        {/* The till's navy band (24 Dec 2026): title and description over a gradient with an orange rule, as on Dialog. */}
        <div className="flex items-center gap-3.5 border-b-[3px] border-b-cta bg-[image:var(--band)] px-6 py-4 text-white">
          {icon ? <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-white/15 text-white">{icon}</span> : null}
          <div className="min-w-0 flex-1">
            {title ? <h2 id={titleId} className="text-[22px] font-bold leading-7 text-white">{title}</h2> : null}
            {description ? <div id={descriptionId} className="mt-0.5 text-sm leading-snug text-white/75">{description}</div> : null}
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-white/15 text-white outline-none transition hover:bg-white/25 focus-visible:ring-2 focus-visible:ring-white/60"><X className="h-5 w-5" /></button>
        </div>
        <div className="flex-1 overflow-y-auto px-6 pb-4 pt-5">{children}</div>
        {footer ? <div className="flex flex-wrap justify-end gap-2 border-t px-6 py-4">{footer}</div> : null}
      </div>
    </div>,
    document.body,
  );
}
