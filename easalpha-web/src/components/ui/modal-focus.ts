"use client";
import { useEffect, useInsertionEffect, useRef, type RefObject } from "react";

/**
 * Keyboard focus for a dialog or sheet: into the panel when nothing in it took the focus, and back where it was when it
 * closes, unless something else has it by then (another dialog opened in its place). Where it was is read before the
 * panel's fields mount: an autofocused search box takes the focus before any effect runs, so read there it was the box
 * itself, and the focus was lost when the dialog closed (review of 22 Dec 2026).
 */
export function useModalFocus(open: boolean, panel: RefObject<HTMLElement | null>): void {
  const before = useRef<HTMLElement | null>(null);
  // Runs before React focuses an autoFocus field (that happens with the layout effects).
  useInsertionEffect(() => {
    if (open) before.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  }, [open]);
  useEffect(() => {
    if (!open) return;
    const box = panel.current;
    // Opened as another closed, in one render (Pay giving way to the receipt): what this one read was the page's body,
    // or a button of the one going away, so it gives the focus back where that one would have.
    const read = before.current;
    const prev = handoff && (!read || read === document.body || !read.isConnected) ? handoff : read;
    if (box && !box.contains(document.activeElement)) box.focus({ preventScroll: true });
    return () => {
      // Still on the page: React's StrictMode (next dev) runs the effects twice on mount, and giving the focus back then
      // took it from an autofocused field and put it on the panel. A real close or unmount has removed the panel first.
      if (box?.isConnected) return;
      const now = document.activeElement;
      if (prev && prev !== document.body && prev.isConnected && !box?.contains(prev) && (!now || now === document.body || !!box?.contains(now))) prev.focus({ preventScroll: true });
      handOff(prev);
    };
  }, [open, panel]);
}

/**
 * Where the focus goes back to from a dialog that closed in this render, for one that opened in its place. React runs
 * every effect cleanup of a render before any new effect, so the new one finds it; cleared once the render is over.
 * Review of 22 Dec 2026: the receipt after Pay, and the customer dialog from the delivery address, kept the page's
 * body as their way back, and the focus was lost when they closed.
 */
let handoff: HTMLElement | null = null;

function handOff(to: HTMLElement | null): void {
  if (!to || to === document.body || !to.isConnected) return;
  handoff = to;
  queueMicrotask(() => { if (handoff === to) handoff = null; });
}
