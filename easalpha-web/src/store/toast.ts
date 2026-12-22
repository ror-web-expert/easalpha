"use client";
import { create } from "zustand";

export interface Toast { id: number; title: string; description?: string; variant: "success" | "error" | "info"; action?: { label: string; onClick: () => void }; duration?: number }

interface ToastState {
  toasts: Toast[];
  push: (t: Omit<Toast, "id">) => void;
  dismiss: (id: number) => void;
  /** Holds a toast on screen while the pointer is over it, so a long message is never taken away mid-read. */
  pause: (id: number) => void;
  resume: (id: number) => void;
}

/**
 * How long each kind stays. An error stays 10 seconds (owner's request, 22 Dec 2026: a printer error flashed past
 * before anyone could read it); every toast also has its close button.
 */
export const TOAST_MS = { success: 4000, info: 6000, error: 10000 } as const;
export const toastDuration = (t: Pick<Toast, "variant" | "duration">) => t.duration ?? TOAST_MS[t.variant];

const timers = new Map<number, { handle: ReturnType<typeof setTimeout> | null; due: number; left: number }>();

/** The time a toast has left on screen: its countdown bar starts there when the card is drawn again. */
export function toastTimeLeft(id: number): number {
  const t = timers.get(id);
  if (!t) return 0;
  return t.handle ? Math.max(0, t.due - Date.now()) : t.left;
}
let seq = 1;
export const useToastStore = create<ToastState>((set) => {
  const remove = (id: number) => { const t = timers.get(id); if (t?.handle) clearTimeout(t.handle); timers.delete(id); set((s) => ({ toasts: s.toasts.filter((x) => x.id !== id) })); };
  const arm = (id: number, ms: number) => timers.set(id, { handle: setTimeout(() => remove(id), ms), due: Date.now() + ms, left: ms });
  return {
    toasts: [],
    push: (t) => {
      const id = seq++;
      set((s) => ({ toasts: [...s.toasts, { ...t, id }] }));
      arm(id, toastDuration(t));
    },
    dismiss: remove,
    pause: (id) => {
      const t = timers.get(id);
      if (!t?.handle) return;
      clearTimeout(t.handle);
      timers.set(id, { handle: null, due: t.due, left: Math.max(0, t.due - Date.now()) });
    },
    resume: (id) => {
      const t = timers.get(id);
      if (!t || t.handle) return;
      arm(id, Math.max(1000, t.left));
    },
  };
});

export const toast = {
  success: (title: string, description?: string) => useToastStore.getState().push({ title, description, variant: "success" }),
  error: (title: string, description?: string, action?: Toast["action"]) => useToastStore.getState().push({ title, description, variant: "error", action }),
  info: (title: string, description?: string) => useToastStore.getState().push({ title, description, variant: "info" }),
  /** Review 3.8: a removal the user can take back for five seconds. */
  undo: (title: string, onUndo: () => void, description?: string) => useToastStore.getState().push({ title, description, variant: "info", duration: 5000, action: { label: "Undo", onClick: onUndo } }),
};
