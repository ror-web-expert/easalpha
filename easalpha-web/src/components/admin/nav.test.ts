import { describe, expect, it } from "vitest";
import { NAV } from "./nav";

// The sidebar follows docs/ARFAPOS-ADMIN-SPEC-2026-12-23.md: the 16 spec groups in the owner's order, spec titles first in
// each group, then the EasAlpha extras; Canteen (an extra group) before Settings.
describe("SPEC sidebar", () => {
  it("has the 16 spec groups in the owner's order, plus Canteen before Settings", () => {
    expect(NAV.map((g) => g.label)).toEqual([
      "Dashboard", "Products", "Orders", "Expenses", "Inventory", "Inventory Reports", "Purchasing", "Suppliers", "Customers", "Staff", "Finance", "Payroll", "Reports", "Riders", "Tables", "Canteen", "Settings",
    ]);
  });

  it("renders the one-screen groups flat and keeps Pending Orders right after Orders", () => {
    for (const l of ["Dashboard", "Expenses", "Tables"]) { const g = NAV.find((x) => x.label === l)!; expect(g.flat, l).toBe(true); expect(g.items).toHaveLength(1); }
    expect(NAV.find((g) => g.label === "Orders")!.items.map((i) => i.label)).toEqual(["Orders", "Pending Orders", "Online & QR orders"]);
  });

  it("names every spec screen with the spec title, spec items before our extras", () => {
    const expect_ = (group: string, first: string[]) => expect(NAV.find((g) => g.label === group)!.items.map((i) => i.label).slice(0, first.length), group).toEqual(first);
    expect_("Products", ["Menus", "Product Catalog", "Deals & Offers", "Promotions", "Areas", "Quick Add Menu"]);
    expect_("Inventory", ["Stock in Hand", "Stock Actions", "Demand", "Items", "Recipes", "Order Inventory", "Unit Management", "Inventory Settings"]);
    expect_("Inventory Reports", ["Daily Stock Sheet", "Stock Ledger", "Consumption", "Waste & Adjustments", "Actual vs Theoretical", "Prep Batches", "Valuation & COGS", "AI Stock Forecast", "Deduction Health"]);
    expect_("Purchasing", ["Purchase Orders", "Purchase Returns", "Purchase Price History", "Purchasers"]);
    expect_("Suppliers", ["Suppliers", "Supplier Ledger", "Supplier Insights", "Supplier Payments"]);
    expect_("Customers", ["Customers", "Customer Insights", "Customer Payments", "Customer Account Notifications", "Customer AR Aging"]);
    expect_("Staff", ["Cashiers Management", "Cashier Sessions", "Order Takers", "Admin Staff"]);
    expect_("Finance", ["Finance Dashboard", "Payment Accounts", "Combined Ledger", "Journal Voucher", "Chart of Accounts", "Fixed Assets", "Liabilities", "Equity", "Financial Statements", "Trial Balance"]);
    expect_("Payroll", ["Overview", "Employees", "Salary Advances", "Run Payroll", "Ledger", "Fingerprint Attendance", "Reports", "Settings"]);
    expect_("Reports", ["Business Overview", "Grand Report", "Sales Reports", "Sales Calendar", "Financial Reports", "Product & Deal Reports", "Category Report", "Order Taker Reports", "Cashier Reports", "Cashier Till Report", "Customer Reports", "Customer Ledger", "Operations Reports", "Cancelled & Modified Orders", "Delivery Riders Reports", "Voucher Performance", "Loyalty Points Report", "Regular Discount Report", "Membership Card Report", "AI Pricing Analysis"]);
    expect_("Riders", ["Delivery Boy Management", "Rider Vault", "Rider App"]);
    expect_("Settings", ["Store Settings", "Payment Methods", "Plan & Billing", "WhatsApp Settings", "Website Config", "Notifications", "Loyalty Points", "Regular Discounts", "Membership Cards", "Vouchers", "Customer Reviews", "Customer Feedback", "Audit Logs"]);
  });

  it("greys out exactly the six spec screens not built yet", () => {
    const soon = NAV.flatMap((g) => g.items.filter((i) => i.soon).map((i) => i.label));
    expect(soon).toEqual(["Areas", "Prep Batches", "Purchasers", "Membership Card Report", "Membership Cards", "Customer Feedback"]);
  });

  it("puts Branding right after Store in Settings", () => {
    const settings = NAV.find((g) => g.label === "Settings")!.items.map((i) => i.label);
    expect(settings.indexOf("Branding")).toBe(settings.indexOf("Store") + 1);
    expect(NAV.find((g) => g.label === "Settings")!.items.find((i) => i.label === "Branding")?.href).toBe("/admin/settings/branding");
  });

  it("ties customer-account and payroll screens to their modules, and keeps the plain customer list always on", () => {
    const all = NAV.flatMap((g) => g.items);
    const byLabel = (l: string, group?: string) => (group ? NAV.find((g) => g.label === group)!.items : all).find((i) => i.label === l)!;
    for (const l of ["Customer Ledger", "Monthly Bills", "Customer Payments", "Customer Account Notifications", "Customer AR Aging"]) expect(byLabel(l, "Customers").module, l).toBe("customer_accounts");
    expect(byLabel("Customer Ledger", "Reports").module).toBe("customer_accounts"); // its API answers module.disabled too
    expect(byLabel("Customer Reports", "Reports").module).toBeUndefined();
    for (const l of ["Overview", "Employees", "Salary Advances", "Run Payroll", "Pay Wages", "Employee Statement", "Fingerprint Attendance"]) expect(byLabel(l, "Payroll").module, l).toBe("payroll");
    expect(byLabel("Customers", "Customers").module).toBeUndefined();
    expect(byLabel("Modules", "Settings").href).toBe("/admin/settings/modules");
    expect(byLabel("Barcode Labels", "Products").href).toBe("/admin/products/labels");
  });

  it("uses the SPEC route roots", () => {
    const hrefs = NAV.flatMap((g) => g.items.map((i) => i.href.split("#")[0]));
    for (const h of hrefs) expect(h).toMatch(/^\/admin(\/(products|inventory|inventory-reports|purchasing|suppliers|customers|staff|finance|payroll|canteen|reports|riders|settings|orders|expenses|tables)(\/.*)?)?$/);
  });
});

describe("settings sections", () => {
  it("puts every settings screen in one of the three areas, each area listed once and in order", async () => {
    const { SETTINGS_SECTIONS } = await import("./nav");
    const settings = NAV.find((g) => g.label === "Settings")!;
    const screens = settings.items.filter((i) => i.href !== "/admin/settings");
    const keys = SETTINGS_SECTIONS.map((s) => s.key);
    expect(keys).toEqual(["Settings", "Store Settings", "More"]);
    expect(screens.every((i) => i.section && keys.includes(i.section))).toBe(true);
    // Contiguous runs: a section heading appears once in the sidebar.
    const runs = screens.map((i) => i.section).filter((s, n, a) => s !== a[n - 1]);
    expect(runs).toEqual(keys);
    expect(screens).toHaveLength(26);
  });
});
