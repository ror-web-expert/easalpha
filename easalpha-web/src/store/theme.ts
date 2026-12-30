"use client";
import { create } from "zustand";

export type Theme = "system" | "light" | "dark";
const KEY = "easalpha.theme";

function apply(theme: Theme) {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  if (theme === "system") root.removeAttribute("data-theme");
  else root.setAttribute("data-theme", theme);
}

interface ThemeState { theme: Theme; setTheme: (t: Theme) => void; init: () => void }

export const useThemeStore = create<ThemeState>((set) => ({
  // Light unless someone picks otherwise: following the computer gave a Windows PC in dark mode a different till from
  // the one beside it (owner's report, 30 Dec 2026). "System" stays a choice.
  theme: "light",
  setTheme: (theme) => {
    try { localStorage.setItem(KEY, theme); } catch {}
    apply(theme);
    set({ theme });
  },
  init: () => {
    let theme: Theme = "light";
    try { theme = (localStorage.getItem(KEY) as Theme) || "light"; } catch {}
    apply(theme);
    set({ theme });
  },
}));
