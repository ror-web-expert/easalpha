"use client";
// The till's shortcut keys, changed by each person for themselves (owner's request, 31 Dec 2026: "any one they select").
// The code keeps speaking of the standard key: tillKey() turns the key pressed into the standard one it stands for, and
// keyName() gives the key to show for it. Kept in this browser per login (the server has no place for a person's own
// settings yet), so another till starts from the standard keys.
import { create } from "zustand";
import { useDeviceStore } from "@/store/device";

/** Each standard key with what it does; the wording covers every screen that uses the key. */
export const TILL_KEYS: [string, string][] = [
  ["F1", "New order"], ["F2", "Search"], ["F3", "Customer"], ["F4", "Hold order"], ["F6", "Waiter"], ["F7", "Orders"],
  ["F8", "Place order, or pay the order picked"], ["F9", "Print bill (on the dashboard: Daily sales)"], ["F10", "Order and pay"],
];
/** The keys a person may choose from. F11 and F12 belong to the browser. */
export const KEY_CHOICES = ["F1", "F2", "F3", "F4", "F5", "F6", "F7", "F8", "F9", "F10", "Insert", "PageUp", "PageDown"];

export type KeyMap = Record<string, string>;
const storeKey = (member: string) => `easalpha.keys.${member}`;

/** Only known keys, each used once: a damaged or older copy never leaves an action without a key. */
export function cleanKeys(raw: unknown): KeyMap {
  const map: KeyMap = Object.fromEntries(TILL_KEYS.map(([k]) => [k, k]));
  if (raw && typeof raw === "object") for (const [k] of TILL_KEYS) {
    const v = (raw as KeyMap)[k];
    if (typeof v === "string" && KEY_CHOICES.includes(v)) map[k] = v;
  }
  return new Set(Object.values(map)).size === TILL_KEYS.length ? map : Object.fromEntries(TILL_KEYS.map(([k]) => [k, k]));
}

/** Gives `action` the key `to`; the action that had it takes the old one, so no two share a key. */
export function assignKey(map: KeyMap, action: string, to: string): KeyMap {
  const holder = Object.keys(map).find((k) => map[k] === to);
  return { ...map, ...(holder ? { [holder]: map[action] } : {}), [action]: to };
}

/** The standard key a pressed key stands for; "" when it was given up and nothing uses it now. */
export function standardKey(map: KeyMap, pressed: string): string {
  const hit = Object.keys(map).find((k) => map[k] === pressed);
  return hit ?? (pressed in map ? "" : pressed);
}

function read(member: string | null): KeyMap {
  try { return cleanKeys(member ? JSON.parse(localStorage.getItem(storeKey(member)) ?? "null") : null); } catch { return cleanKeys(null); }
}

export const useKeyStore = create<{ member: string | null; map: KeyMap; load: (member: string | null) => void; save: (map: KeyMap) => void }>((set, get) => ({
  member: null,
  map: cleanKeys(null),
  load: (member) => { if (member !== get().member) set({ member, map: read(member) }); },
  save: (map) => {
    const { member } = get();
    try { if (member) localStorage.setItem(storeKey(member), JSON.stringify(map)); } catch {}
    set({ map });
  },
}));

const current = () => useDeviceStore.getState().session?.membership?.id ?? null;
function loaded(): KeyMap {
  useKeyStore.getState().load(current());
  return useKeyStore.getState().map;
}
export const tillKey = (e: Pick<KeyboardEvent, "key">): string => standardKey(loaded(), e.key);
/** For a message outside a component. */
export const keyName = (standard: string): string => loaded()[standard] ?? standard;
/** For a component: follows a change at once. */
export function useKeyName(): (standard: string) => string {
  const member = useDeviceStore((s) => s.session?.membership?.id ?? null);
  const saved = useKeyStore((s) => s.map);
  const owner = useKeyStore((s) => s.member);
  const map = owner === member ? saved : read(member);
  return (k) => map[k] ?? k;
}
