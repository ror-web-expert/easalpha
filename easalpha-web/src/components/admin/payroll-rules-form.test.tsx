import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { AttendanceRuleSet } from "@/lib/types";
import { api } from "@/lib/api";

// 29 Dec 2026 review (payroll-screens-0, payroll-screens-5): on a business that had saved no attendance rules the
// Defaults tab showed "A day with no scan counts as absent" off, no weekly off, gap 0 and no shift, while payroll ran
// on the rule a new row holds; and Save rules, with a shift time blank as the form invited, failed with a server error.
vi.mock("@/lib/api", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/lib/api")>()), api: vi.fn() }));

import { DefaultRulesForm, EmployeeRulesForm } from "./payroll-rules-form";

// What GET /employees/rules serves before the Defaults are saved (AttendanceRule.new, no id), and a saved rule.
const inForce = (over: Partial<AttendanceRuleSet> = {}): AttendanceRuleSet => ({
  id: null as unknown as string, employee_id: null, shift_start: "10:00", shift_end: "22:00", grace_minutes: 15, late_fine_minor: 0, late_fine_after_minutes: 30, absent_rule: "calendar_days", fixed_divisor: 26,
  working_days: [1, 2, 3, 4, 5, 6], require_fingerprint_to_close_shift: false, rules_enabled: true, late_after_minutes: null, half_day_after_minutes: null, absent_after_minutes: null, overtime_enabled: false,
  overtime_rate_minor_per_hour: 0, no_scan_counts_absent: true, free_lates: 0, free_half_days: 0, free_absents: 0, late_penalty: "fine_only", half_day_penalty: "lose_day", absent_penalty: "lose_day",
  half_day_fine_minor: 0, absent_fine_minor: 0, fine_cap_minor: null, checkout_gap_minutes: 5, ...over,
});

const calls: { path: string; method?: string; body?: Record<string, unknown> }[] = [];
function serve(rules: AttendanceRuleSet[]) {
  vi.mocked(api).mockImplementation((async (path: string, opts: { method?: string; body?: Record<string, unknown> } = {}) => {
    calls.push({ path, method: opts.method, body: opts.body });
    if (path === "/employees/rules" && opts.method === "PUT") return { ...inForce(), id: "r-1" };
    if (path === "/employees/rules") return { data: rules };
    return { data: [] };
  }) as typeof api);
}
const show = (ui: React.ReactNode) => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>{ui}</QueryClientProvider>);
const saved = () => calls.find((c) => c.method === "PUT")?.body;
const noScan = () => screen.getByRole("switch", { name: "A day with no scan counts as absent" });

beforeEach(() => { calls.length = 0; vi.mocked(api).mockReset(); });
afterEach(cleanup);

describe("the Defaults tab before any rules are saved", () => {
  it("shows the rules payroll runs on, says they are not saved and what the shift is until then", async () => {
    serve([inForce()]);
    show(<DefaultRulesForm businessHours="06:01 to 02:01" />);
    await waitFor(() => expect(noScan()).toHaveAttribute("aria-checked", "true"));
    expect(screen.getByRole("checkbox", { name: "Sunday" })).toBeChecked();
    expect(screen.getByRole("checkbox", { name: "Monday" })).not.toBeChecked();
    expect(screen.getByLabelText("Gap (minutes)")).toHaveValue(5);
    expect(screen.getByLabelText("Shift start")).toHaveValue("10:00");
    expect(screen.getByLabelText("Shift end")).toHaveValue("22:00");
    expect(screen.getByText("Not saved yet")).toBeInTheDocument();
    expect(document.body.textContent).toContain("business hours (06:01 to 02:01) are the shift");
    expect(document.body.textContent).not.toContain("Blank fields fall back to business hours");
  });

  it("saves them as shown, with both shift times", async () => {
    serve([inForce()]);
    show(<DefaultRulesForm businessHours="06:01 to 02:01" />);
    await waitFor(() => expect(noScan()).toBeInTheDocument());
    fireEvent.click(screen.getAllByRole("button", { name: "Save rules" })[0]);
    await waitFor(() => expect(saved()).toBeTruthy());
    expect(saved()).toMatchObject({ shift_start: "10:00", shift_end: "22:00", no_scan_counts_absent: true, working_days: [1, 2, 3, 4, 5, 6], checkout_gap_minutes: 5 });
    expect(saved()?.employee_id).toBeUndefined();
  });

  it("does not say Not saved yet once the Defaults are saved", async () => {
    serve([inForce({ id: "r-1", shift_start: "09:00", no_scan_counts_absent: false })]);
    show(<DefaultRulesForm businessHours="06:01 to 02:01" />);
    await waitFor(() => expect(noScan()).toHaveAttribute("aria-checked", "false"));
    expect(screen.getByLabelText("Shift start")).toHaveValue("09:00");
    expect(screen.queryByText("Not saved yet")).toBeNull();
  });
});

describe("a blank shift time", () => {
  it("asks for the time and keeps Save rules off, instead of posting a blank", async () => {
    serve([inForce({ id: "r-1" })]);
    show(<DefaultRulesForm businessHours="06:01 to 02:01" />);
    await waitFor(() => expect(screen.getByLabelText("Shift start")).toHaveValue("10:00"));
    fireEvent.change(screen.getByLabelText("Shift start"), { target: { value: "" } });
    expect(screen.getByText("Enter the shift start time")).toBeInTheDocument();
    for (const b of screen.getAllByRole("button", { name: "Save rules" })) expect(b).toBeDisabled();
    fireEvent.change(screen.getByLabelText("Shift start"), { target: { value: "11:00" } });
    for (const b of screen.getAllByRole("button", { name: "Save rules" })) expect(b).toBeEnabled();
  });
});

describe("an employee's override before any Defaults are saved", () => {
  it("starts from the rules in force and creates the override with a shift", async () => {
    serve([inForce()]);
    show(<EmployeeRulesForm employeeId="e-1" businessHours="06:01 to 02:01" />);
    fireEvent.click(await screen.findByRole("button", { name: "Create override" }));
    await waitFor(() => expect(noScan()).toHaveAttribute("aria-checked", "true"));
    expect(screen.getByRole("checkbox", { name: "Sunday" })).toBeChecked();
    expect(screen.getByLabelText("Shift start")).toHaveValue("10:00");
    expect(screen.queryByText("Not saved yet")).toBeNull(); // that note is about the Defaults
    fireEvent.click(screen.getAllByRole("button", { name: "Create override" })[0]);
    await waitFor(() => expect(saved()).toBeTruthy());
    expect(saved()).toMatchObject({ employee_id: "e-1", shift_start: "10:00", shift_end: "22:00", no_scan_counts_absent: true });
  });
});
