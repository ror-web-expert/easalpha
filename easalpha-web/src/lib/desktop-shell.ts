"use client";
// Two small things the till tells the desktop app (0.7.0 and later), beside printing and the backup file:
// whose till this is, for the window's title ("Sky Cafe - EasAlpha POS"), and that a shift was just closed, the quiet
// moment at which the app asks "Update now?" when a new version is waiting.
//
// A till in a browser, or on an older desktop app, has neither call and nothing happens. Nothing here may fail a sale
// or a shift close: every call is in a try and its answer is not waited for.
import type { EasAlphaDesktop } from "@/lib/print";
import { useDeviceStore } from "@/store/device";

/** The desktop app's bridge, read straight off the window (as lib/till-backup.ts does). */
function desktopApp(): EasAlphaDesktop | undefined {
  try {
    return typeof window === "undefined" ? undefined : window.easalphaDesktop;
  } catch {
    return undefined;
  }
}

/** Called when a shift has been closed, online or offline. */
export function tellDesktopShiftClosed(): void {
  try {
    const call = desktopApp()?.shiftClosed;
    if (typeof call === "function") void Promise.resolve(call()).catch(() => undefined);
  } catch {
    /* an app that cannot be told still closed the shift */
  }
}

let lastName: string | null = null;
/** Tells the desktop app the business's name, once per change. */
export function tellDesktopBusinessName(name: string | null | undefined): void {
  const next = (name ?? "").trim();
  if (next === lastName) return;
  try {
    const call = desktopApp()?.setBusinessName;
    if (typeof call !== "function") return;
    call(next);
    lastName = next;
  } catch {
    /* the title is only a label */
  }
}

let watching = false;
/** Keeps the window's title in step with the business this device is paired to (pairing, unpairing, a renamed business). */
export function watchDesktopTitle(): void {
  if (watching || typeof window === "undefined") return;
  watching = true;
  try {
    tellDesktopBusinessName(useDeviceStore.getState().business?.name);
    useDeviceStore.subscribe((s) => tellDesktopBusinessName(s.business?.name));
  } catch {
    watching = false;
  }
}

// The till loads this file with its actions (lib/pos-actions.ts), so the title follows the pairing from the first screen.
watchDesktopTitle();
