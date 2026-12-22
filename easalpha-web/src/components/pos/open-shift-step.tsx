"use client";
import { useState } from "react";
import { Wallet } from "lucide-react";
import { openShift } from "@/lib/pos-actions";
import { errorMessage } from "@/lib/api";
import { usePosCan } from "@/store/device";
import { toast } from "@/store/toast";
import { Button, MoneyInput } from "@/components/ui";
import { cn } from "@/lib/utils";

/**
 * A6 (canteen speed work, 22 Dec 2026): no shift is open and the restaurant wants one before cash is taken. Instead of
 * a dead end the payment screen opens the shift right here, with the opening float, and the payment goes on. Offline
 * the shift opens on the till and syncs later, as on the Shift & cash screen. A role without shift permission is told
 * who can open one.
 */
export function OpenShiftStep({ className, onOpened }: { className?: string; onOpened?: () => void }) {
  const can = usePosCan();
  const allowed = can("shifts.own", "shifts.any");
  const [opening, setOpening] = useState(0);
  const [busy, setBusy] = useState(false);
  const open = async () => {
    setBusy(true);
    try {
      const r = await openShift(opening);
      toast.success(r.offline ? "Shift opened on till; syncs later" : "Shift opened");
      onOpened?.();
    } catch (e) { toast.error("Could not open the shift", errorMessage(e)); }
    finally { setBusy(false); }
  };
  return (
    <div data-testid="open-shift-step" className={cn("flex flex-col gap-3 rounded-[14px] border border-amber-300 bg-amber-50 p-3.5", className)}>
      <div className="flex items-center gap-2.5">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-amber-100 text-amber-800"><Wallet className="h-5 w-5" /></span>
        <div className="min-w-0">
          <p className="text-[15px] font-bold text-amber-900">No shift is open on this till</p>
          <p className="text-[13px] text-amber-900/80">{allowed ? "Open one to take cash. The opening float goes into the drawer count." : "A cashier with shift permission or a manager opens the shift from Shift & cash."}</p>
        </div>
      </div>
      {allowed ? (
        <div className="flex flex-wrap items-end gap-2.5">
          <label className="flex flex-col gap-1"><span className="text-xs font-semibold text-amber-900/80">Opening cash</span><MoneyInput value={opening} onChange={setOpening} className="h-12 w-40 text-lg" aria-label="Opening cash" /></label>
          <Button size="lg" onClick={open} loading={busy} className="min-h-12">Open shift</Button>
        </div>
      ) : null}
    </div>
  );
}
