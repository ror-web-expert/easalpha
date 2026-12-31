import { describe, expect, it } from "vitest";
import { kitchenTimer, remindersDue, waitingSince, waitingTone } from "./kitchen-timer";

describe("the kitchen timer", () => {
  const t = kitchenTimer(null);
  it("starts with the owner's rule: 10 minutes, one hour, one hour", () => {
    expect(t).toMatchObject({ remindMinutes: 10, prepareMinutes: 60, readyMinutes: 60, reminderSound: true, autoMoveSound: true, tillNotice: true, volume: 60 });
    expect(kitchenTimer({ "pos.kds.reminder_minutes": 0, "pos.kds.till_notice": false, "pos.kds.volume": 500 })).toMatchObject({ remindMinutes: 0, tillNotice: false, volume: 100 });
  });
  it("reminds every ten minutes until the order moves by itself", () => {
    expect([9, 10, 19, 20, 59, 60, 300].map((m) => remindersDue(m, t))).toEqual([0, 1, 1, 2, 5, 0, 0]);
    expect(remindersDue(300, { remindMinutes: 0, prepareMinutes: 60 })).toBe(0);
  });
  it("turns a waiting card amber at 10 minutes and red at 30", () => {
    expect([5, 10, 29, 30].map((m) => waitingTone(m, 10))).toEqual(["normal", "warning", "warning", "red"]);
  });
  it("counts from when the waiting lines were sent, or a pre-order came on the screen", () => {
    const at = (h: number) => `2026-12-31T0${h}:00:00.000Z`;
    const o = { placed_at: at(1), created_at: at(1), scheduled_for: null, items: [{ status: "ready", sent_at: at(1) }, { status: "sent", sent_at: at(3) }] };
    expect(waitingSince(o)).toBe(Date.parse(at(3)));
    expect(waitingSince({ ...o, scheduled_for: at(8) })).toBe(Date.parse(at(6)));
  });
});
