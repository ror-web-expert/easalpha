import { describe, expect, it } from "vitest";
import type { AttendanceRuleSet } from "@/lib/types";
import { BLANK_RULES, ruleToForm, rulesPayload, showsCurrentBusinessDay, validateRulesForm } from "./payroll-helpers";

// 29 Dec 2026 review (payroll-screens-0, payroll-screens-5): a business that had saved no attendance rules saw blanks
// of the form's own on the Defaults tab (a no-scan day not absent, no weekly off, gap 0, no shift) while payroll ran on
// the rule a new row holds on the server, and saving the form with a blank shift time failed with a server error.

// What GET /employees/rules serves before the Defaults are saved: AttendanceRule.new, with no id.
const IN_FORCE = {
  id: null as unknown as string, employee_id: null, shift_start: "10:00", shift_end: "22:00", grace_minutes: 15, late_fine_minor: 0, late_fine_after_minutes: 30, absent_rule: "calendar_days", fixed_divisor: 26,
  working_days: [1, 2, 3, 4, 5, 6], require_fingerprint_to_close_shift: false, rules_enabled: true, late_after_minutes: 15, half_day_after_minutes: null, absent_after_minutes: null, overtime_enabled: false,
  overtime_rate_minor_per_hour: 0, no_scan_counts_absent: true, free_lates: 0, free_half_days: 0, free_absents: 0, late_penalty: "fine_only", half_day_penalty: "lose_day", absent_penalty: "lose_day",
  half_day_fine_minor: 0, absent_fine_minor: 0, fine_cap_minor: null, checkout_gap_minutes: 5,
} satisfies AttendanceRuleSet;

describe("the rules a business has before it saves any", () => {
  it("shows the rule the server serves as in force: a no-scan day absent, Sunday off, gap 5, shift 10:00 to 22:00", () => {
    const f = ruleToForm(IN_FORCE);
    expect(f).toMatchObject({ no_scan_counts_absent: true, weekly_offs: [0], checkout_gap_minutes: "5", shift_start: "10:00", shift_end: "22:00", rules_enabled: true, absent_penalty: "lose_day" });
  });
  it("starts a form that has no rule from the same rule, not from blanks of its own", () => {
    expect(ruleToForm(null)).toEqual(ruleToForm(IN_FORCE));
    expect(BLANK_RULES).toEqual(ruleToForm(IN_FORCE));
  });
  it("saves that rule as it is shown", () => {
    expect(validateRulesForm(ruleToForm(IN_FORCE))).toEqual({});
    expect(rulesPayload(ruleToForm(IN_FORCE))).toMatchObject({ no_scan_counts_absent: true, working_days: [1, 2, 3, 4, 5, 6], checkout_gap_minutes: 5, shift_start: "10:00", shift_end: "22:00" });
  });
});

describe("shift times on the rules form", () => {
  it("asks for both times instead of posting a blank the server cannot store", () => {
    const e = validateRulesForm({ ...BLANK_RULES, shift_start: "", shift_end: "" });
    expect(e.shift_start).toBe("Enter the shift start time");
    expect(e.shift_end).toBe("Enter the shift end time");
    expect(validateRulesForm({ ...BLANK_RULES, shift_start: "09:00", shift_end: "" })).toEqual({ shift_end: "Enter the shift end time" });
    expect(validateRulesForm({ ...BLANK_RULES, shift_start: "9", shift_end: "21:00" })).toEqual({ shift_start: "Use HH:MM" });
    expect(validateRulesForm({ ...BLANK_RULES, shift_start: "09:00", shift_end: "21:00" })).toEqual({});
  });
  it("never sends a shift time as null: a blank one is left out, which keeps the saved time", () => {
    const body = JSON.parse(JSON.stringify(rulesPayload({ ...BLANK_RULES, shift_start: "", shift_end: "", late_after_minutes: "" })));
    expect(body).not.toHaveProperty("shift_start");
    expect(body).not.toHaveProperty("shift_end");
    expect(body.late_after_minutes).toBeNull(); // a blank threshold still clears it
  });
});

describe("the Today tab's day", () => {
  it("is the current business day only when the day shown is the one running now", () => {
    expect(showsCurrentBusinessDay("2026-10-06", "2026-10-06")).toBe(true);
    expect(showsCurrentBusinessDay("2026-10-05", "2026-10-06")).toBe(false);
    expect(showsCurrentBusinessDay("2026-10-06T00:00:00Z", "2026-10-06")).toBe(true);
    expect(showsCurrentBusinessDay("2026-10-06", null)).toBe(false);
    expect(showsCurrentBusinessDay(undefined, "2026-10-06")).toBe(false);
  });
});
