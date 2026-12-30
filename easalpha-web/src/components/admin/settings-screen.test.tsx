import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { Session, SettingKey, SettingsResponse } from "@/lib/types";
import { useAuthStore } from "@/store/auth";
import { changedValues, controlFor, editValue, methodKindLabel, payloadValue, paymentMethodOptions, SettingsGroupPage } from "./settings-screen";

const k = (key: string, type: SettingKey["type"], value: unknown = null, extra: Partial<SettingKey> = {}): SettingKey =>
  ({ key, group: "point_of_sale", screen: "Test", type, label: key, value, default: null, ...extra });

describe("controlFor", () => {
  it("maps types to controls", () => {
    expect(controlFor(k("pos.kds.red_sound", "boolean")).control).toBe("switch");
    expect(controlFor(k("pos.kds.timeout_minutes", "integer")).control).toBe("number");
    expect(controlFor(k("charges.service_charge.value", "number")).control).toBe("number");
    expect(controlFor(k("pos.receipt.header", "string")).control).toBe("text");
    // Display Settings, Tile size: small or large tiles on the till.
    expect(controlFor(k("catalog.display.tile_size", "string"))).toEqual({ control: "select", options: [expect.objectContaining({ value: "small" }), expect.objectContaining({ value: "large" })] });
    expect(controlFor(k("security.expense_report_pin", "pin")).control).toBe("pin");
    expect(controlFor(k("store.linked_stores", "json")).control).toBe("json");
  });

  it("gives selects to known string suffixes", () => {
    expect(controlFor(k("pos.receipt.language", "string")).options?.map((o) => o.value)).toEqual(["en", "ur"]);
    expect(controlFor(k("charges.service_charge.mode", "string")).options?.map((o) => o.value)).toEqual(["percent", "fixed"]);
    expect(controlFor(k("tax.pra.environment", "string")).options?.map((o) => o.value)).toEqual(["sandbox", "production"]);
    expect(controlFor(k("pos.receipt.paper", "string")).options?.map((o) => o.value)).toEqual(["80", "58"]);
    // S16: the business's own methods once loaded; these are only the fallback, with Khata named as everywhere else.
    expect(controlFor(k("pos.order_behavior.default_payment_method", "string")).control).toBe("payment-method");
    expect(controlFor(k("pos.order_behavior.default_payment_method", "string")).options?.map((o) => o.value)).toEqual(["cash", "card", "easypaisa", "jazzcash", "bank", "khata"]);
    expect(controlFor(k("pos.order_behavior.default_payment_method", "string")).options?.find((o) => o.value === "khata")?.label).toBe("Khata (account)");
  });

  it("lists the business's own payment methods for the default, Raast and catalogue additions included", () => {
    const methods = [
      { code: "cash", name: "Cash", active: true }, { code: "raast", name: "Raast", active: true }, { code: "sadapay", name: "SadaPay", active: true },
      { code: "card", name: "Card", active: false }, { code: "canteen_subsidy", name: "Canteen subsidy", active: true, internal: true },
    ];
    expect(paymentMethodOptions(methods, "cash", [])).toEqual([{ value: "cash", label: "Cash" }, { value: "raast", label: "Raast" }, { value: "sadapay", label: "SadaPay" }]);
    expect(paymentMethodOptions(methods, "card", []).map((o) => o.value)).toContain("card"); // the saved one stays visible
    expect(paymentMethodOptions(undefined, "cash", [{ value: "cash", label: "Cash" }])).toEqual([{ value: "cash", label: "Cash" }]);
  });

  it("names payment kinds as people say them (S13: \"Qr\")", () => {
    expect(methodKindLabel("qr")).toBe("QR");
    expect(methodKindLabel("khata")).toBe("Khata (account)");
    expect(methodKindLabel("wallet")).toBe("Mobile wallet");
    expect(methodKindLabel("future")).toBe("Future");
  });

  it("edits money in rupees and stores paisa (S11)", () => {
    const key = k("big_void_alert_minor", "money", 500_000);
    expect(controlFor(key).control).toBe("money");
    expect(editValue(key)).toBe(5000);
    expect(payloadValue(key, 7500.5)).toBe(750_050);
    expect(payloadValue(key, null)).toBeNull();
  });

  it("renders customer fields and order types as checkbox sets", () => {
    expect(controlFor(k("pos.customer_fields", "json")).control).toBe("checkbox-set");
    // ARFAPOS Customer Fields (24 Dec 2026): Gender, Category, Company name, Department, Roll no / Emp ID after EasAlpha's four.
    expect(controlFor(k("pos.customer_fields", "json")).options?.map((o) => o.value)).toEqual(["name", "phone", "email", "address", "gender", "category", "company_name", "department", "roll_no"]);
    expect(controlFor(k("charges.service_charge.order_types", "json")).control).toBe("checkbox-set");
  });

  it("treats masked string secrets as password fields", () => {
    expect(controlFor(k("tax.pra.bearer_token", "string")).control).toBe("secret");
  });
});

describe("edit and payload values", () => {
  it("starts pins blank even when the API says they are set", () => {
    expect(editValue(k("security.expense_report_pin", "pin", "set"))).toBe("");
  });
  it("round-trips json through text", () => {
    const key = k("store.linked_stores", "json", ["a"]);
    const text = editValue(key);
    expect(text).toBe('[\n  "a"\n]');
    expect(payloadValue(key, text)).toEqual(["a"]);
    expect(() => payloadValue(key, "{oops")).toThrow();
  });
  it("sends null for a cleared text field and a blank number", () => {
    expect(payloadValue(k("pos.receipt.footer_qr_url", "string", "x"), "")).toBeNull();
    expect(editValue(k("pos.kds.timeout_minutes", "integer", null))).toBeNull();
  });
});

describe("changedValues", () => {
  it("returns only keys that differ", () => {
    expect(changedValues({ a: 1, b: "x", c: true }, { a: 1, b: "y", c: false })).toEqual({ b: "y", c: false });
  });
  it("compares arrays by content", () => {
    expect(changedValues({ a: ["name", "phone"] }, { a: ["name", "phone"] })).toEqual({});
    expect(changedValues({ a: ["name"] }, { a: ["name", "phone"] })).toEqual({ a: ["name", "phone"] });
  });
  it("skips a blank pin so saving leaves it unchanged", () => {
    const pin = k("security.expense_report_pin", "pin", "set");
    const original = { [pin.key]: editValue(pin) };
    expect(changedValues(original, { [pin.key]: "" })).toEqual({});
    expect(changedValues(original, { [pin.key]: "1234" })).toEqual({ [pin.key]: "1234" });
  });
});

vi.mock("@/lib/api", () => ({
  api: vi.fn(async (): Promise<SettingsResponse> => ({
    version: 7,
    groups: {
      point_of_sale: {
        name: "Point of Sale",
        screens: {
          "Customer Required": [k("pos.customer_required.takeaway", "boolean", false, { screen: "Customer Required" })],
          "KDS Alerts": [k("pos.kds.timeout_minutes", "integer", 10, { screen: "KDS Alerts" })],
        },
      },
    },
  })),
  errorMessage: (e: unknown) => String(e),
}));

describe("SettingsGroupPage", () => {
  const signIn = (permissions: string[]) => useAuthStore.setState({ session: { permissions } as unknown as Session });
  afterEach(() => { cleanup(); useAuthStore.setState({ session: null }); });

  it("renders one card per screen and the version line", async () => {
    signIn(["settings.manage"]);
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(<QueryClientProvider client={qc}><SettingsGroupPage group="point_of_sale" title="Point of Sale" /></QueryClientProvider>);
    expect(await screen.findByText("Customer Required")).toBeInTheDocument();
    expect(screen.getByText("KDS Alerts")).toBeInTheDocument();
    expect(screen.getByText(/Settings version 7/)).toBeInTheDocument();
    expect(screen.getByRole("switch")).toHaveAttribute("aria-checked", "false");
    expect(screen.getByDisplayValue("10")).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: "Save" })).toHaveLength(2);
  });

  // QA of 6 Nov 2026, P6: a manager without settings.manage got these forms editable, and every Save failed.
  it("shows the values read-only without settings.manage: no Save, every control off, a note why", async () => {
    signIn(["app.admin", "staff.manage", "menu.edit"]);
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(<QueryClientProvider client={qc}><SettingsGroupPage group="point_of_sale" title="Point of Sale" /></QueryClientProvider>);
    expect(await screen.findByText("Customer Required")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Save" })).toBeNull();
    expect(screen.getAllByText("Read only")).toHaveLength(2);
    expect(screen.getByRole("note").textContent).toContain("Changing it needs Settings, Manage");
    expect(screen.getByRole("switch").closest("fieldset")).toHaveAttribute("disabled");
    expect(screen.getByDisplayValue("10")).toBeDisabled();
  });
});
