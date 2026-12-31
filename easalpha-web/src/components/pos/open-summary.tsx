"use client";
// "37 open · Rs 45,088 unpaid" for the bottom bar of the screens that keep no order list of their own.
import { useEffect, useState } from "react";
import { listLocalOrders } from "@/lib/pos-actions";
import { businessDayFor } from "@/lib/business-day";
import { OPEN_STATUSES, owesMoney } from "@/lib/order-views";
import { useDeviceStore } from "@/store/device";
import { useCatalogStore } from "@/store/catalog";
import { formatMoney } from "@/lib/money";

export function OpenSummary() {
  const day = businessDayFor(useDeviceStore((s) => s.branch)?.day_end_time);
  const currency = useCatalogStore((s) => s.catalog?.business.currency);
  const [sum, setSum] = useState<{ open: number; unpaid: number } | null>(null);
  useEffect(() => {
    let live = true;
    const load = async () => {
      // The till's own copy; where the browser gives no storage the summary is simply not shown.
      try {
        const open = (await listLocalOrders(day)).filter((o) => OPEN_STATUSES.includes(o.status) && o.sync_status !== "rejected");
        if (live) setSum({ open: open.length, unpaid: open.filter(owesMoney).reduce((s, o) => s + o.total_minor - o.paid_minor, 0) });
      } catch {}
    };
    void load();
    const t = setInterval(() => void load(), 15_000);
    return () => { live = false; clearInterval(t); };
  }, [day]);
  return sum ? <span className="hidden md:inline">{sum.open} open · {formatMoney(sum.unpaid, currency)} unpaid</span> : null;
}
