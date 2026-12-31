"use client";
// "Enter PIN" before Expenses and Reports open from the dashboard (EASALPHA_POS_SPEC 1.8; the owner chose the 4-digit
// sign-in PIN). The server checks the PIN and its permission, and answers with a short session for that area only.
import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { Delete, ShieldCheck } from "lucide-react";
import { api, errorMessage } from "@/lib/api";
import type { Session } from "@/lib/types";
import { useAuthStore } from "@/store/auth";
import { useSyncStore } from "@/store/sync";
import { Dialog, PinDots } from "@/components/ui";
import { cn } from "@/lib/utils";
import { TILL_AREAS } from "./till-frame";

export type PinArea = "expenses" | "reports" | "settings";
const KEYS = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "Clear", "0", "⌫"];

export function PinUnlock({ area, onClose, onUnlocked }: { area: PinArea | null; onClose: () => void; /** Takes the short session instead of opening the area's first page (Settings). */ onUnlocked?: (s: Session, expiresAt: number) => void }) {
  const router = useRouter();
  const qc = useQueryClient();
  const offline = useSyncStore((s) => s.status === "offline");
  const [pin, setPin] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const sending = useRef(false);
  const taken = useRef(onUnlocked);
  taken.current = onUnlocked;
  useEffect(() => { setPin(""); setError(null); }, [area]);

  const press = useCallback((k: string) => {
    if (sending.current) return;
    setPin((p) => (k === "Clear" ? "" : k === "⌫" ? p.slice(0, -1) : p.length < 4 ? p + k : p));
  }, []);
  useEffect(() => {
    if (!area || pin.length < 4 || sending.current) return;
    sending.current = true;
    setBusy(true); setError(null);
    api<Session>("/devices/pin_unlock", { method: "POST", auth: "pos", body: { pin, area }, timeoutMs: 8000 })
      .then((s) => {
        qc.removeQueries({ type: "inactive" }); // nothing an earlier login read shows under this one
        // Half a minute early, so the page closes by itself and never on a refused save.
        const expiresAt = Date.now() + (s.expires_in - 30) * 1000;
        if (taken.current) { taken.current(s, expiresAt); return; }
        useAuthStore.getState().enterFromTill(s, { area, expiresAt });
        router.push(TILL_AREAS[area].home);
      })
      .catch((e) => setError(errorMessage(e)))
      .finally(() => { sending.current = false; setBusy(false); setPin(""); });
  }, [pin, area, qc, router]);
  useEffect(() => {
    if (!area || offline) return;
    const onKey = (e: KeyboardEvent) => {
      const k = e.key === "Backspace" ? "⌫" : e.key === "Delete" ? "Clear" : e.key;
      if (!KEYS.includes(k)) return;
      e.preventDefault();
      press(k);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [area, offline, press]);

  return (
    <Dialog open={!!area} onClose={onClose} title="Enter PIN" icon={<ShieldCheck className="h-6 w-6" />} size="sm"
      description={area ? area === "settings" ? "4-digit PIN of the owner, or of anyone who may change settings" : `4-digit PIN required to open ${TILL_AREAS[area].title}` : undefined}>
      {offline ? <p role="alert" className="py-8 text-center text-sm text-fg-secondary">The till is offline. {area ? TILL_AREAS[area].title : "This page"} needs the internet.</p> : (
        <div className="space-y-4 pb-4 pt-1">
          <div aria-live="polite" aria-label={`${pin.length} of 4 digits entered`}><PinDots length={4} filled={busy ? 4 : pin.length} /></div>
          <p role="alert" className="min-h-5 text-center text-sm font-medium text-danger">{error}</p>
          <div className="grid grid-cols-3 gap-2">
            {KEYS.map((k) => (
              <button key={k} type="button" disabled={busy} onClick={() => press(k)} aria-label={k === "⌫" ? "Backspace" : k} title={k === "⌫" ? "Backspace" : undefined}
                className={cn("grid h-14 place-items-center rounded-[10px] border border-border bg-high text-xl font-semibold hover:bg-muted disabled:opacity-60", k === "Clear" && "text-sm text-fg-secondary", k === "⌫" && "border-transparent bg-red-100 text-red-800 hover:bg-red-200")}>
                {k === "⌫" ? <Delete className="h-5 w-5" /> : k}
              </button>
            ))}
          </div>
        </div>
      )}
    </Dialog>
  );
}
