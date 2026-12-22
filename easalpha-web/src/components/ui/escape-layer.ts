"use client";
import { useEffect, useLayoutEffect, useRef } from "react";

/**
 * Open dialogs and sheets, newest last. Escape closes only the newest (review of 22 Dec 2026: Escape in Receive payment
 * also closed the Customer dialog under it, and the cashier had to search for the customer again). A key a field has
 * already used (a search clearing its text) closes nothing.
 */
const layers: symbol[] = [];

export function useEscapeLayer(open: boolean, onClose: () => void): void {
  const close = useRef(onClose);
  useLayoutEffect(() => { close.current = onClose; });
  useEffect(() => {
    if (!open) return;
    const me = Symbol("layer");
    layers.push(me);
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented || layers[layers.length - 1] !== me) return;
      e.preventDefault();
      e.stopPropagation();
      close.current();
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      const i = layers.lastIndexOf(me);
      if (i >= 0) layers.splice(i, 1);
    };
  }, [open]);
}
