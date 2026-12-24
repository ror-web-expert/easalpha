"use client";
import Link from "next/link";
import { Settings, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { PageHeader } from "@/components/admin/page";
import { Select } from "@/components/ui";

// ARFAPOS Store Settings (24 Dec 2026): "All store settings behind one left menu". The menu lists the spec's groups
// and items in the spec's order, then an EasAlpha group with our extras. A spec item opens on /admin/settings?s=<id>
// (its fields on the right with one Save); the older routes (settings/store, /point-of-sale, ...) render inside the
// same shell with their item or group selected, so every bookmark and sidebar link keeps working.

export interface SettingsItem {
  id: string; label: string;
  /** A registry screen: group and screen name in GET /settings. */
  group?: string; screen?: string;
  /** Where the item opens when it is not /admin/settings?s=<id>. */
  href?: string;
}
export interface SettingsMenuGroup { label: string; items: SettingsItem[] }

const pos = (id: string, label: string, screen = label): SettingsItem => ({ id, label, group: "point_of_sale", screen });

export const SETTINGS_MENU: SettingsMenuGroup[] = [
  { label: "General", items: [{ id: "language", label: "Language", group: "store", screen: "Language" }, { id: "currency-region", label: "Currency & Region" }] },
  { label: "Store", items: [
    { id: "store-profile", label: "Store Profile", href: "/admin/settings/store" },
    { id: "store-management", label: "Store Management", href: "/admin/settings/store-management" },
    { id: "business-hours", label: "Business Hours", href: "/admin/settings/business-hours" },
  ] },
  { label: "Point of sale", items: [
    pos("order-taker", "Order Taker"), pos("customer-required", "Customer Required"), pos("customer-fields", "Customer Fields"), pos("order-behavior", "Order Behavior"),
    pos("pos-notifications", "POS Notifications"), pos("kds-alerts", "KDS Alerts"), pos("kds-history", "KDS History"), pos("barcode-scanning", "Barcode Scanning"), pos("areas", "Areas"),
    pos("product-add-ons", "Product Add-ons"), pos("estimates", "Estimates"), pos("pending-order-reminder", "Pending Order Reminder"), pos("receipt-branding", "Receipt Branding"),
    pos("print-server", "Print Server"), pos("app-updates", "App Updates"),
  ] },
  { label: "Charges & tax", items: [
    { id: "service-charge", label: "Service Charge", group: "charges_tax", screen: "Service Charge" },
    { id: "delivery-charge", label: "Delivery Charge", group: "charges_tax", screen: "Delivery Charge" },
    { id: "pra-e-ims", label: "PRA e-IMS", group: "charges_tax", screen: "PRA e-IMS" },
  ] },
  { label: "Inventory", items: [{ id: "sections", label: "Sections" }, { id: "stock-alerts", label: "Stock Alerts", group: "inventory", screen: "Stock Alerts" }, { id: "reset-stock", label: "Reset Stock" }] },
  { label: "Security & cash", items: [
    { id: "change-password", label: "Change Password" }, { id: "signed-in-devices", label: "Signed-In Devices" },
    { id: "expense-report-pin", label: "Expense & Report PIN", group: "security_cash", screen: "Expense & Report PIN" },
    { id: "cashier-pin", label: "Cashier PIN", group: "security_cash", screen: "Cashier PIN" },
    { id: "cashier-drawer", label: "Cashier Drawer", group: "security_cash", screen: "Cashier Drawer" },
  ] },
  { label: "EasAlpha", items: [
    { id: "tax", label: "Tax", group: "charges_tax", screen: "Tax" },
    pos("payment-screen", "Payment Screen"), pos("display-settings", "Display Settings"),
    { id: "rider-app", label: "Rider App", group: "store", screen: "Rider App" },
    { id: "branding", label: "Branding", href: "/admin/settings/branding" },
    { id: "paired-devices", label: "Paired tills and screens", href: "/admin/settings/devices" },
    { id: "modules", label: "Modules", href: "/admin/settings/modules" },
    { id: "qr", label: "QR ordering", href: "/admin/settings/qr" },
    { id: "checklists", label: "Opening and closing", href: "/admin/settings/checklists" },
    { id: "needs-attention", label: "Needs attention", href: "/admin/settings/needs-attention" },
    { id: "integrations", label: "Integrations", href: "/admin/settings/integrations" },
    { id: "checklist", label: "Setup checklist", href: "/admin/settings/checklist" },
  ] },
];

/** The groups whose whole page (every screen at once) still exists: Point of sale, Charges & tax, Security & cash. */
export const GROUP_PAGES: Record<string, { label: string; href: string }> = {
  point_of_sale: { label: "Point of sale", href: "/admin/settings/point-of-sale" },
  charges_tax: { label: "Charges & tax", href: "/admin/settings/charges-tax" },
  security_cash: { label: "Security & cash", href: "/admin/settings/security-cash" },
};

export const DEFAULT_SETTINGS_ITEM = "language";
export const ALL_SETTINGS_ITEMS: SettingsItem[] = SETTINGS_MENU.flatMap((g) => g.items);
export const itemHref = (it: SettingsItem): string => it.href ?? `/admin/settings?s=${it.id}`;
export const findSettingsItem = (id: string | null | undefined): SettingsItem | undefined => ALL_SETTINGS_ITEMS.find((it) => it.id === id);

/** The heading of one section in the right pane: title and one line left, its Save (or other actions) right. */
export function SectionHeader({ icon: Icon, title, description, actions, className }: { icon?: LucideIcon; title: string; description?: string; actions?: React.ReactNode; className?: string }) {
  return (
    <div className={cn("mb-4 flex flex-wrap items-start justify-between gap-3", className)}>
      <div className="flex min-w-0 items-start gap-3">
        {Icon ? <span className="mt-0.5 grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-primary-soft text-primary" aria-hidden="true"><Icon className="h-5 w-5" /></span> : null}
        <div className="min-w-0">
          <h2 className="text-lg font-semibold leading-6 tracking-[-0.01em] text-heading">{title}</h2>
          {description ? <p className="mt-0.5 text-sm text-fg-muted">{description}</p> : null}
        </div>
      </div>
      {actions ? <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div> : null}
    </div>
  );
}

/** Page header, the left menu and the right pane. `active` is the selected item's id; `activeGroup` highlights a
 *  whole group when a group page (every screen of Point of sale at once) is open. */
export function SettingsShell({ active, activeGroup, children }: { active?: string; activeGroup?: string; children: React.ReactNode }) {
  const current = active ?? "";
  return (
    <>
      <PageHeader icon={Settings} title="Store Settings" description="Everything the till, the website and the reports follow, behind one menu. Changes reach the tills on their next sync." />
      <div className="grid gap-6 lg:grid-cols-[15rem_minmax(0,1fr)]">
        <div className="lg:hidden">
          <Select aria-label="Settings section" value={ALL_SETTINGS_ITEMS.some((it) => it.id === current) ? current : ""} onChange={(e) => { const it = findSettingsItem(e.target.value); if (it) window.location.assign(itemHref(it)); }}>
            <option value="" disabled>Choose a section</option>
            {SETTINGS_MENU.map((g) => (
              <optgroup key={g.label} label={g.label}>{g.items.map((it) => <option key={it.id} value={it.id}>{it.label}</option>)}</optgroup>
            ))}
          </Select>
        </div>
        <nav aria-label="Settings sections" className="sticky top-4 hidden max-h-[calc(100vh-2rem)] self-start overflow-y-auto rounded-2xl border bg-card p-2 lg:block">
          {SETTINGS_MENU.map((g) => {
            const page = Object.values(GROUP_PAGES).find((p) => p.label === g.label);
            const groupActive = activeGroup === g.label;
            return (
              <div key={g.label} className="mb-1">
                {page ? (
                  <Link href={page.href} className={cn("block rounded-md px-3 pb-1 pt-2 text-[11px] font-semibold uppercase tracking-wide hover:text-fg", groupActive ? "text-primary" : "text-fg-muted")} title="Open every section of this group on one page">{g.label}</Link>
                ) : <div className="px-3 pb-1 pt-2 text-[11px] font-semibold uppercase tracking-wide text-fg-muted">{g.label}</div>}
                <ul>
                  {g.items.map((it) => {
                    const selected = it.id === current;
                    return (
                      <li key={it.id}>
                        <Link href={itemHref(it)} aria-current={selected ? "page" : undefined}
                          className={cn("flex min-h-9 items-center rounded-md px-3 text-sm transition-colors", selected ? "bg-primary-soft font-medium text-primary" : "text-fg-secondary hover:bg-muted hover:text-fg")}>
                          {it.label}
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              </div>
            );
          })}
        </nav>
        <div className="min-w-0">{children}</div>
      </div>
    </>
  );
}
