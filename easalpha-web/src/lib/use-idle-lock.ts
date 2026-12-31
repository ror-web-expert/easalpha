"use client";
import { useEffect, useRef } from "react";

/** Calls `lock` after `minutes` without a touch or a key (0 for never): the till, and the admin pages it opens. */
export function useIdleLock(active: boolean, minutes: number, lock: () => void) {
  const last = useRef(0);
  useEffect(() => {
    if (!active || !(minutes > 0)) return;
    const bump = () => { last.current = Date.now(); };
    bump();
    const events = ["pointerdown", "keydown", "touchstart"];
    events.forEach((e) => window.addEventListener(e, bump));
    const t = setInterval(() => { if (Date.now() - last.current > minutes * 60_000) lock(); }, 10_000);
    return () => { events.forEach((e) => window.removeEventListener(e, bump)); clearInterval(t); };
  }, [active, minutes, lock]);
}
