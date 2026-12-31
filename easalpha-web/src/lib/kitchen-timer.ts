// The kitchen timer on the screens (owner's rule, 31 Dec 2026). The server moves the orders (Kitchen::Timer); the
// kitchen display plays the sounds and colours the cards from the same settings.
import type { KitchenOrder } from "@/lib/types";

type Settings = Record<string, unknown> | null | undefined;
const num = (s: Settings, key: string, fallback: number) => { const v = s?.[`pos.kds.${key}`]; const n = v === undefined || v === null || v === "" ? fallback : Number(v); return Number.isFinite(n) ? n : fallback; };
const on = (s: Settings, key: string) => { const v = s?.[`pos.kds.${key}`]; return !(v === false || v === "false"); };

/** Told apart by ear: a tune for a new order, two short knocks as a reminder, a falling chime when one moves by itself. */
export const KITCHEN_SOUNDS = {
  newOrder: [523, 659, 784, 1047, 784, 1047],
  reminder: [880, 880],
  autoMove: [988, 784, 587],
  ready: [660, 990],
};

export function kitchenTimer(settings: Settings) {
  return {
    remindMinutes: num(settings, "reminder_minutes", 10),
    prepareMinutes: num(settings, "auto_prepare_minutes", 60),
    readyMinutes: num(settings, "auto_ready_minutes", 60),
    reminderSound: on(settings, "reminder_sound"),
    autoMoveSound: on(settings, "auto_move_sound"),
    tillNotice: on(settings, "till_notice"),
    volume: Math.min(100, Math.max(10, num(settings, "volume", 60))),
  };
}

/** When the wait to be started began: its lines were sent, or a pre-order came on the screen two hours before it is due. */
export function waitingSince(o: Pick<KitchenOrder, "placed_at" | "created_at" | "scheduled_for"> & { items: { status: string; sent_at?: string | null }[] }): number {
  const sent = o.items.filter((i) => i.status === "sent" && i.sent_at).map((i) => new Date(i.sent_at as string).getTime());
  const due = o.scheduled_for ? new Date(o.scheduled_for).getTime() - 2 * 3_600_000 : 0;
  return Math.max(sent.length ? Math.max(...sent) : new Date(o.placed_at ?? o.created_at).getTime(), due);
}

/** How many reminders an order's wait has earned: one each time the reminder time passes again; none once it moves by itself. */
export function remindersDue(waitedMinutes: number, t: { remindMinutes: number; prepareMinutes: number }): number {
  if (t.remindMinutes <= 0 || waitedMinutes < t.remindMinutes) return 0;
  if (t.prepareMinutes > 0 && waitedMinutes >= t.prepareMinutes) return 0;
  return Math.floor(waitedMinutes / t.remindMinutes);
}

/** A waiting card: amber at the first reminder, red at the third (10 and 30 minutes as set at first). */
export function waitingTone(waitedMinutes: number, remindMinutes: number): "normal" | "warning" | "red" {
  if (remindMinutes <= 0 || waitedMinutes < remindMinutes) return "normal";
  return waitedMinutes >= remindMinutes * 3 ? "red" : "warning";
}
