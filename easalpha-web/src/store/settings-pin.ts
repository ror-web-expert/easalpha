"use client";
// The PIN that lets a Manager change the store's settings on the till (owner, 1 Jan 2027). Its short session is kept
// in memory only, for the person signed in, and goes when it ends, when the till locks or when somebody else signs in.
import { create } from "zustand";
import type { Session } from "@/lib/types";
import { useDeviceStore } from "./device";

interface SettingsPin { session: Session | null; expiresAt: number; member: string | null; open: (s: Session, expiresAt: number) => void; clear: () => void }
const signedIn = () => useDeviceStore.getState().session?.membership?.id ?? null;

export const useSettingsPin = create<SettingsPin>()((set) => ({
  session: null, expiresAt: 0, member: null,
  open: (session, expiresAt) => set({ session, expiresAt, member: signedIn() }),
  clear: () => set({ session: null, expiresAt: 0, member: null }),
}));

/** The session, while it may still be used. */
export function livePin(p: Pick<SettingsPin, "session" | "expiresAt" | "member">, now = Date.now()): Session | null {
  return p.session && p.expiresAt > now && p.member === signedIn() ? p.session : null;
}
useDeviceStore.subscribe?.((s) => { const p = useSettingsPin.getState(); if (p.session && (s.session?.membership?.id ?? null) !== p.member) p.clear(); });
