"use client";
import { useEffect } from "react";

/**
 * Where a till opens, in one place for the PIN pad and /setup. The desktop app opens /setup at every launch (and, up to
 * desktop 0.6.1, on its Reload too); /setup sends a till here, so the simple till opens on Home like after a PIN, and a
 * reload comes back to the screen it left instead of the menu (owner's report, 22 Dec 2026).
 */
type Settings = Record<string, unknown> | null | undefined;

/** Devices whose own token names nobody: there the kitchen display needs someone signed in; the queue and token lists do not. */
export const TILL_DEVICE_KINDS = ["till", "tablet"];

export const simpleOn = (settings: Settings) => !!settings && String(settings["pos.simple_mode"] ?? "") === "true";

/** The simple till's hub is Home; the classic till's is the Sell screen. Back buttons outside the till go here. */
export function tillHome(settings: Settings): "/pos/home" | "/pos" {
  return simpleOn(settings) ? "/pos/home" : "/pos";
}

/** The first screen after the PIN or a launch: Home in simple mode unless its start screen is set to the menu. */
export function tillLanding(settings: Settings): "/pos/home" | "/pos" {
  return simpleOn(settings) && String(settings!["pos.simple_mode.start"] ?? "home") !== "menu" ? "/pos/home" : "/pos";
}

const KEY = "easalpha.till.screen";

/** A till screen worth coming back to after a reload: any POS page but the PIN pad and pairing, or the kitchen display. */
export function resumable(path: string | null | undefined): path is string {
  if (!path || !path.startsWith("/") || path.startsWith("//")) return false;
  const p = path.split(/[?#]/)[0].replace(/\/+$/, "");
  if (p === "/pos/pin" || p === "/pos/pair") return false;
  return p === "/pos" || p.startsWith("/pos/") || p === "/kitchen";
}

/** Notes the page this window is leaving. Session storage lives as long as the window, so a fresh launch starts clean. */
export function rememberTillScreen(): void {
  try {
    const here = window.location.pathname + window.location.search;
    if (resumable(here)) sessionStorage.setItem(KEY, here);
    else sessionStorage.removeItem(KEY);
  } catch { /* storage refused: a reload lands on the till's first screen */ }
}

export function rememberedTillScreen(): string | null {
  try {
    const v = sessionStorage.getItem(KEY);
    return resumable(v) ? v : null;
  } catch {
    return null;
  }
}

/** Where /setup sends a till that is already set up: the screen it was on before a reload, else its first screen. */
export function tillEntry(settings: Settings, remembered: string | null): string {
  return resumable(remembered) ? remembered : tillLanding(settings);
}

/** Remembers the open page whenever it unloads (such as the desktop app's Reload through /setup) for tillEntry. */
export function useRememberTillScreen(): void {
  useEffect(() => {
    window.addEventListener("pagehide", rememberTillScreen);
    return () => window.removeEventListener("pagehide", rememberTillScreen);
  }, []);
}
