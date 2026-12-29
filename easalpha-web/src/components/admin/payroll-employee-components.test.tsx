import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { EmployeeFull, Session } from "@/lib/types";
import { api } from "@/lib/api";
import { useAuthStore } from "@/store/auth";

// 29 Dec 2026 review. payroll-screens-4: adding a Percent salary component posted default_amount_minor: null and the
// API answered 500. payroll-screens-2: the employee dialog offers Amount or % of base on every component; the API now
// prices the payslip by what the employee's row holds, and serves the row as it is priced (one of amount_minor and
// percent), so the dialog has to send exactly what it shows.
vi.mock("next/link", () => ({ default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => <a href={href} {...rest}>{children}</a> }));
vi.mock("@/lib/api", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/lib/api")>()), api: vi.fn() }));

import { blankEmployee, ComponentsPanel, EmployeeDialog, employeePayload, employeeToForm } from "./payroll-employees";

const signIn = () =>
  useAuthStore.setState({ session: { access_token: "t", refresh_token: "r", user: { name: "Sana" }, business: { id: "biz", name: "Karachi Grill", settings: {} }, branch: { id: "b1" }, membership: { id: "m1", role: { name: "Owner", system_key: "owner" } }, permissions: ["app.admin", "staff.manage", "payroll.manage", "PAYROLL"], businesses: [], modules: { customer_accounts: true, payroll: true, canteen: false } } as unknown as Session, branchId: "b1" });
const show = (ui: React.ReactNode) => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>{ui}</QueryClientProvider>);

const RENT = { id: "sc-rent", name: "House rent", kind: "earning", default_amount_minor: 500_000, is_percent: false, percent: null };
const EOBI = { id: "sc-eobi", name: "EOBI", kind: "deduction", default_amount_minor: 0, is_percent: true, percent: "1.0" };

const calls: { path: string; method?: string; body?: Record<string, unknown> }[] = [];
function serve() {
  vi.mocked(api).mockImplementation((async (path: string, opts: { method?: string; body?: Record<string, unknown> } = {}) => {
    calls.push({ path, method: opts.method, body: opts.body });
    if (path === "/employees/components" && opts.method === "POST") return { id: "sc-new", ...opts.body };
    if (path === "/employees/components") return { data: [RENT, EOBI] };
    return { data: [] };
  }) as typeof api);
}
const posted = (path: string) => calls.find((c) => c.path === path && c.method === "POST")?.body;
const savedEmployee = () => calls.find((c) => c.path.startsWith("/employees") && (c.method === "PATCH" || (c.method === "POST" && c.path === "/employees")))?.body as { components: unknown[] } | undefined;

// What GET /employees serves for the components now: the figure in force, one of amount_minor and percent.
const ali = (components: EmployeeFull["components"]): EmployeeFull => ({
  id: "e-1", branch_id: null, membership_id: null, department_id: null, department: null, name: "Ali Raza", phone: null, cnic: null, designation: "Cook", pay_frequency: "monthly",
  joined_on: "2026-01-01", left_on: null, fingerprint_enrolled: false, fingerprint_id: null, fingerprint_enrolled_at: null, fingerprint_revoked_at: null, shares_tips: false, notes: null, archived_at: null, whatsapp_notify: true,
  base_salary_minor: 3_000_000, components,
});

beforeEach(() => { calls.length = 0; vi.mocked(api).mockReset(); signIn(); serve(); });
afterEach(() => { cleanup(); useAuthStore.setState({ session: null, branchId: null }); });

describe("adding a salary component", () => {
  it("posts a Percent component with a default amount of 0, never null", async () => {
    show(<ComponentsPanel />);
    fireEvent.change(await screen.findByLabelText("Name"), { target: { value: "Tax" } });
    fireEvent.change(screen.getByLabelText("Kind"), { target: { value: "deduction" } });
    fireEvent.change(screen.getByLabelText("Calculation"), { target: { value: "percent" } });
    fireEvent.change(screen.getByLabelText("Default percent"), { target: { value: "2" } });
    fireEvent.click(screen.getByRole("button", { name: "Add" }));
    await waitFor(() => expect(posted("/employees/components")).toBeTruthy());
    expect(posted("/employees/components")).toEqual({ name: "Tax", kind: "deduction", is_percent: true, default_amount_minor: 0, percent: 2 });
  });

  it("says what removing a component does to pay", async () => {
    show(<ComponentsPanel />);
    expect(await screen.findByText("House rent")).toBeInTheDocument();
    expect(document.body.textContent).toContain("Removing a component takes it off every employee's pay from the next payroll run");
  });
});

describe("what a save sends for each component", () => {
  const row = (c: { amount_minor: number; percent: string; mode?: "amount" | "percent" }) =>
    (employeePayload({ ...blankEmployee(), name: "Ali", components: [{ salary_component_id: "sc-1", ...c }] }) as { components: { amount_minor: number | null; percent: number | null }[] }).components[0];

  it("sends the percent alone in percent mode and the amount alone in amount mode", () => {
    expect(row({ mode: "percent", amount_minor: 0, percent: "10" })).toMatchObject({ amount_minor: null, percent: 10 });
    expect(row({ mode: "amount", amount_minor: 500_000, percent: "" })).toMatchObject({ amount_minor: 500_000, percent: null });
  });
  it("follows the mode shown, not a figure left over from the other mode", () => {
    expect(row({ mode: "amount", amount_minor: 500_000, percent: "10" })).toMatchObject({ amount_minor: 500_000, percent: null });
    expect(row({ mode: "percent", amount_minor: 500_000, percent: "" })).toMatchObject({ amount_minor: null, percent: 0 });
  });
  it("sends an amount of zero so that it pays nothing on a Percent component too", () => {
    // amount 0 with no percent is how older saves stored "no figure" on a Percent component, which pays its default.
    expect(row({ mode: "amount", amount_minor: 0, percent: "" })).toMatchObject({ amount_minor: 0, percent: 0 });
  });
  it("opens the row in the mode the API serves", () => {
    const f = employeeToForm(ali([{ id: "c-1", salary_component_id: "sc-rent", name: "House rent", kind: "earning", amount_minor: null, percent: 10 }, { id: "c-2", salary_component_id: "sc-eobi", name: "EOBI", kind: "deduction", amount_minor: 37_000, percent: null }]));
    expect(f.components).toEqual([{ salary_component_id: "sc-rent", amount_minor: 0, percent: "10", mode: "percent" }, { salary_component_id: "sc-eobi", amount_minor: 37_000, percent: "", mode: "amount" }]);
  });
});

describe("the components editor in the employee dialog", () => {
  const open = (components: EmployeeFull["components"]) => {
    const e = ali(components);
    show(<EmployeeDialog form={employeeToForm(e)} onClose={() => {}} employee={e} />);
  };

  it("starts a new row from the component's own default, so the dialog shows what will be paid", async () => {
    open([]);
    const dialog = await screen.findByRole("dialog");
    await waitFor(() => expect(within(dialog).getByRole("button", { name: /Add component/ })).toBeEnabled());
    fireEvent.click(within(dialog).getByRole("button", { name: /Add component/ }));
    expect(within(dialog).getByLabelText("Amount or percent")).toHaveValue("amount");
    // Changing to a Percent component shows its default percent, not the amount left from the first one.
    fireEvent.change(within(dialog).getByLabelText("Component"), { target: { value: "sc-eobi" } });
    expect(within(dialog).getByLabelText("Amount or percent")).toHaveValue("percent");
    expect(within(dialog).getByLabelText("Percent")).toHaveValue(1);
    fireEvent.click(within(dialog).getByRole("button", { name: "Save" }));
    await waitFor(() => expect(savedEmployee()).toBeTruthy());
    expect(savedEmployee()?.components).toEqual([{ salary_component_id: "sc-eobi", amount_minor: null, percent: 1 }]);
  });

  it("keeps % of base while the field is cleared and retyped on a Fixed component", async () => {
    open([{ id: "c-1", salary_component_id: "sc-rent", name: "House rent", kind: "earning", amount_minor: 500_000, percent: null }]);
    const dialog = await screen.findByRole("dialog");
    await waitFor(() => expect(within(dialog).getByLabelText("Component")).toHaveValue("sc-rent"));
    fireEvent.change(within(dialog).getByLabelText("Amount or percent"), { target: { value: "percent" } });
    fireEvent.change(within(dialog).getByLabelText("Percent"), { target: { value: "" } });
    expect(within(dialog).getByLabelText("Amount or percent")).toHaveValue("percent"); // it used to fall back to Amount here
    fireEvent.change(within(dialog).getByLabelText("Percent"), { target: { value: "10" } });
    expect(dialog.textContent).toContain("on the current base");
    fireEvent.click(within(dialog).getByRole("button", { name: "Save" }));
    await waitFor(() => expect(savedEmployee()).toBeTruthy());
    expect(savedEmployee()?.components).toEqual([{ salary_component_id: "sc-rent", amount_minor: null, percent: 10 }]);
  });

  it("lets a Percent component be switched to an Amount", async () => {
    open([{ id: "c-2", salary_component_id: "sc-eobi", name: "EOBI", kind: "deduction", amount_minor: null, percent: 1 }]);
    const dialog = await screen.findByRole("dialog");
    await waitFor(() => expect(within(dialog).getByLabelText("Component")).toHaveValue("sc-eobi"));
    fireEvent.change(within(dialog).getByLabelText("Amount or percent"), { target: { value: "amount" } });
    expect(within(dialog).getByLabelText("Amount or percent")).toHaveValue("amount"); // it used to jump back to % of base
    expect(within(dialog).getByLabelText("Amount")).toBeInTheDocument();
  });
});
