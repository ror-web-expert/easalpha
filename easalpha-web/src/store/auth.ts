"use client";
import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import type { Session } from "@/lib/types";

/** A page of the admin opened from the till's dashboard (EASALPHA_POS_SPEC 1.8), and when its PIN runs out. */
export type TillArea = "expenses" | "reports" | "customers" | "attendance" | "settings";
export interface TillPage { area: TillArea; /** null: the cashier's own till sign-in, which renews itself. */ expiresAt: number | null;
  /** Where the bar's Back button goes when not the dashboard: the Settings tab the page was opened from. */
  back?: string }

// While a till has an admin page open, the session here is the PIN's and nothing is written to the browser's storage:
// the admin login saved there (this tab's or another's) is never replaced, and a reload cannot bring the PIN's back.
let onTill = false;
const AREA_KEY = "easalpha.till-page";
/** The till page this tab had open, kept over a reload so it goes back to the dashboard and not to the login page. */
export function lastTillArea(): TillArea | null {
  try { return sessionStorage.getItem(AREA_KEY) as TillArea | null; } catch { return null; }
}
const BACK_KEY = "easalpha.till-page-back";
/** The Settings tab that page was opened from, if it was. */
export function lastTillBack(): string | null {
  try { return sessionStorage.getItem(BACK_KEY); } catch { return null; }
}
const noteArea = (area: TillArea | null, back?: string) => {
  try {
    if (area) sessionStorage.setItem(AREA_KEY, area); else sessionStorage.removeItem(AREA_KEY);
    if (area && back) sessionStorage.setItem(BACK_KEY, back); else sessionStorage.removeItem(BACK_KEY);
  } catch {}
};
const adminStorage = {
  getItem: (k: string) => localStorage.getItem(k),
  setItem: (k: string, v: string) => { if (!onTill) localStorage.setItem(k, v); },
  removeItem: (k: string) => { if (!onTill) localStorage.removeItem(k); },
};

interface AuthState {
  till: TillPage | null;
  /** Opens an admin area on the till with the session a PIN gave (or the cashier's own). */
  enterFromTill: (s: Session, page: TillPage) => void;
  /** Back on the till: the PIN's session goes and the admin login saved in this browser is read again. */
  leaveTill: () => void;
  session: Session | null;
  branchId: string | null;
  hydrated: boolean;
  setSession: (s: Session | null) => void;
  setTokens: (access: string, refresh: string) => void;
  setBranch: (id: string | null) => void;
  clear: () => void;
}

// Admin (web) login. Tokens live in localStorage only; never in cookies.
export const useAuthStore = create<AuthState>()(
  persist(
    (set) => ({
      session: null,
      branchId: null,
      hydrated: false,
      till: null,
      enterFromTill: (session, till) => { onTill = true; noteArea(till.area, till.back); set({ session, branchId: session.branch?.id ?? null, till }); },
      leaveTill: () => {
        noteArea(null);
        if (!onTill) return;
        set({ session: null, branchId: null, till: null });
        onTill = false;
        void useAuthStore.persist.rehydrate();
      },
      setSession: (session) => set({ session, branchId: session?.branch?.id ?? null }),
      setTokens: (access_token, refresh_token) =>
        set((s) => (s.session ? { session: { ...s.session, access_token, refresh_token } } : {})),
      setBranch: (branchId) => set({ branchId }),
      clear: () => set({ session: null, branchId: null }),
    }),
    {
      name: "easalpha.auth",
      storage: createJSONStorage(() => adminStorage),
      skipHydration: true,
      partialize: (s) => ({ session: s.session, branchId: s.branchId }),
      onRehydrateStorage: () => () => useAuthStore.setState({ hydrated: true }),
    },
  ),
);

export function hasPermission(perms: string[] | undefined, ...codes: string[]) {
  if (!perms) return false;
  return codes.some((c) => perms.includes(c));
}

export function useCan() {
  const perms = useAuthStore((s) => s.session?.permissions);
  return (...codes: string[]) => hasPermission(perms, ...codes);
}
