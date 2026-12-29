// Scheduled reports: what the form says about the hour a report is sent at.
// A run reports the days before its own date on the branch's clock (Reports::Scheduled.as_of_for in the API). A run
// between midnight and the branch's day end (02:01 by default) comes while the last of those days is still trading.
// A branch whose day ends in the evening (from noon on) is the exception: a run reports only days that have closed.
import type { Branch } from "@/lib/types";

type ClockBranch = Pick<Branch, "id" | "is_main" | "day_end_time">;

/** The branch whose clock and day end a schedule follows: the one picked, or the main branch for "All branches". */
export function scheduleBranch<T extends ClockBranch>(branches: T[] | undefined, branchId: string): T | undefined {
  return branches?.find((b) => (branchId ? b.id === branchId : b.is_main)) ?? (branchId ? undefined : branches?.[0]);
}

/** True when a run at hour:00 comes before the day end ("02:01"): the business day is still open then. */
export function runsBeforeDayEnd(hour: number, dayEnd: string | null | undefined): boolean {
  const m = /^(\d{1,2}):(\d{2})/.exec(dayEnd ?? "");
  return !!m && hour * 60 < Number(m[1]) * 60 + Number(m[2]);
}

export const hourLabel = (h: number) => `${((h + 11) % 12) + 1}:00 ${h < 12 ? "am" : "pm"}`;

/** True when the day end is from noon on ("23:30"): an evening one, as Reports::Scheduled.evening_day_end? in the API. */
export function endsInTheEvening(dayEnd: string | null | undefined): boolean {
  const m = /^(\d{1,2}):(\d{2})/.exec(dayEnd ?? "");
  return !!m && Number(m[1]) >= 12;
}

/** The line under the hour picker. 29 Dec 2026 review: 12, 1 and 2 am were offered without a word.
 *  29 Dec 2026 check: a branch whose day ends in the evening was told to pick a later hour at every hour before it,
 *  9 am too. There a run before the day end reports the days that have closed, so nothing needs saying. */
export function hourHint(hour: number, dayEnd: string | null | undefined): string {
  if (!runsBeforeDayEnd(hour, dayEnd) || endsInTheEvening(dayEnd)) return "Branch time zone";
  return `Branch time zone. The business day is still open at this hour (it ends at ${dayEnd}), so the report counts its last day only up to ${hourLabel(hour)}. Pick a later hour for the whole day.`;
}
