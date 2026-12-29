import { describe, expect, it } from "vitest";
import { endsInTheEvening, hourHint, runsBeforeDayEnd, scheduleBranch } from "./report-schedule";

const main = { id: "m", is_main: true, day_end_time: "02:01" };
const north = { id: "n", is_main: false, day_end_time: "04:00" };

// 29 Dec 2026 review: the hour picker offered 12, 1 and 2 am without a word, although a run at those hours comes
// before the business day has ended (02:01) and so counts the last day only up to that hour.
describe("the hour of a scheduled report", () => {
  it("knows which hours come before the branch's day end", () => {
    expect([0, 1, 2].map((h) => runsBeforeDayEnd(h, "02:01"))).toEqual([true, true, true]);
    expect([3, 9, 23].map((h) => runsBeforeDayEnd(h, "02:01"))).toEqual([false, false, false]);
    expect(runsBeforeDayEnd(2, "02:00")).toBe(false);
    expect(runsBeforeDayEnd(0, "00:00")).toBe(false);
    expect(runsBeforeDayEnd(1, null)).toBe(false);
    expect(runsBeforeDayEnd(1, undefined)).toBe(false);
  });

  it("follows the branch picked, or the main branch for all branches", () => {
    expect(scheduleBranch([north, main], "n")).toBe(north);
    expect(scheduleBranch([north, main], "")).toBe(main);
    expect(scheduleBranch(undefined, "")).toBeUndefined();
  });

  it("says under the picker that the day is still open at such an hour, and only then", () => {
    expect(hourHint(9, "02:01")).toBe("Branch time zone");
    expect(hourHint(3, "02:01")).toBe("Branch time zone");
    expect(hourHint(1, "02:01")).toBe("Branch time zone. The business day is still open at this hour (it ends at 02:01), so the report counts its last day only up to 1:00 am. Pick a later hour for the whole day.");
    expect(hourHint(0, "02:01")).toContain("only up to 12:00 am");
    expect(hourHint(3, "04:00")).toContain("it ends at 04:00");
  });

  // 29 Dec 2026 check: with a day end of 23:30 every hour of the day got "Pick a later hour for the whole day",
  // although the API reports only closed days for such a branch (a 9 am run sends the day that ended last evening).
  it("says nothing more for a branch whose day ends in the evening, whatever the hour", () => {
    expect([0, 9, 18, 23].map((h) => hourHint(h, "23:30"))).toEqual(Array(4).fill("Branch time zone"));
    expect(hourHint(9, "12:00")).toBe("Branch time zone");
    expect(hourHint(20, "18:00")).toBe("Branch time zone");
    // Noon is where the API draws the line: a day end before it is one in the small hours.
    expect(endsInTheEvening("12:00")).toBe(true);
    expect(endsInTheEvening("11:59")).toBe(false);
    expect(endsInTheEvening("02:01")).toBe(false);
    expect(endsInTheEvening(null)).toBe(false);
    expect(hourHint(9, "11:59")).toContain("it ends at 11:59");
  });
});
