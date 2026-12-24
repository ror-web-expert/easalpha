"use client";
import Link from "next/link";
import { LayoutGrid, Palette, SlidersHorizontal } from "lucide-react";
import { SettingsScreenCard, SettingsVersion, useSettings } from "@/components/admin/settings-screen";
import { ReadOnlyNotice, useCanEdit } from "@/components/admin/read-only";
import { ScannerTestCard } from "@/components/admin/scanner-test-card";
import { GROUP_PAGES, SectionHeader, findSettingsItem, type SettingsItem } from "@/components/admin/settings-shell";
import { Button, Card, CardBody, EmptyState, Loading } from "@/components/ui";
import { StoreManagementSection } from "./store-management";
import { BusinessHoursSection } from "./business-hours";
import { CurrencyRegionSection, StoreProfileSection } from "./store-profile";
import { ChangePasswordSection, SignedInDevicesSection } from "./security";
import { ResetStockSection, SectionsSection } from "./inventory";

// The right pane of Store Settings: one section's fields with one Save. A registry item renders its screen card from
// GET /settings; the custom items (profile, branches, hours, password, sessions, sections, reset) have their own body.

const CUSTOM: Record<string, () => React.ReactNode> = {
  "currency-region": () => <CurrencyRegionSection />,
  "store-profile": () => <StoreProfileSection />,
  "store-management": () => <StoreManagementSection />,
  "business-hours": () => <BusinessHoursSection />,
  "change-password": () => <ChangePasswordSection />,
  "signed-in-devices": () => <SignedInDevicesSection />,
  sections: () => <SectionsSection />,
  "reset-stock": () => <ResetStockSection />,
};

/** What a registry screen gets besides its card: a link to the page the setting governs, or a test card. */
const EXTRAS: Record<string, React.ReactNode> = {
  areas: <Link href="/admin/products/areas"><Button variant="secondary"><LayoutGrid className="h-4 w-4" /> Manage areas</Button></Link>,
  "product-add-ons": <Link href="/admin/products/modifier-groups"><Button variant="secondary"><SlidersHorizontal className="h-4 w-4" /> Modifier groups</Button></Link>,
  "receipt-branding": <Link href="/admin/settings/branding"><Button variant="secondary"><Palette className="h-4 w-4" /> Logo and QR code</Button></Link>,
};
const AFTER: Record<string, React.ReactNode> = { "barcode-scanning": <ScannerTestCard /> };
const DESCRIPTIONS: Record<string, string> = {
  language: "The language of the admin and the till screens.",
  "order-taker": "Which order types refuse to go without a waiter (order taker) picked on the till.",
  "customer-required": "Order types that need a customer selected before the order is placed.",
  "customer-fields": "The details asked for when a customer is added on the till.",
  "order-behavior": "How an order moves from the basket to paid: confirmation, unpaid orders, the payment screen, printing.",
  "pos-notifications": "Sounds, badges and toasts on the till.",
  "kds-alerts": "Sounds and the timeout that turns a kitchen card red.",
  "kds-history": "How long finished orders stay visible on the kitchen display.",
  "barcode-scanning": "Scanner prefix, suffix and timing; scale labels; what happens on an unknown code.",
  areas: "Selling areas: counters with their own categories and staff.",
  "product-add-ons": "Extras and sizes offered on the till through modifier groups.",
  estimates: "Priced quotations saved without taking payment.",
  "pending-order-reminder": "The badge for open orders and when it turns red.",
  "receipt-branding": "What prints at the top and bottom of every receipt. The logo itself and the QR code image live under Branding.",
  "print-server": "The desktop computer every order-taker tablet prints through.",
  "app-updates": "How the desktop till takes new versions.",
  "service-charge": "The service charge pre-filled on the payment screen.",
  "delivery-charge": "The delivery charge pre-filled on delivery orders; zones may override it.",
  "pra-e-ims": "The Punjab Revenue Authority registration used for tax invoices.",
  "stock-alerts": "Which stock events raise an alert under Notifications.",
  "expense-report-pin": "The PIN asked before expenses and reports open on the till.",
  "cashier-pin": "PINs for cashier actions on the till.",
  "cashier-drawer": "Whether payments land in each cashier's own till account.",
  tax: "Whether orders carry tax at all.",
  "payment-screen": "What the till's payment screen offers besides taking the money.",
  "display-settings": "Simple mode and the look of the product tiles on the till.",
  "rider-app": "What the till shows from the rider app.",
};

/** One registry screen: its card (one Save) with the group's page linked for the full set. */
function ScreenSection({ item }: { item: SettingsItem }) {
  const q = useSettings();
  const canEdit = useCanEdit();
  const keys = item.group && item.screen ? q.data?.groups[item.group]?.screens[item.screen] : undefined;
  const page = item.group ? GROUP_PAGES[item.group] : undefined;
  return (
    <>
      <SectionHeader title={item.label} description={DESCRIPTIONS[item.id]} actions={EXTRAS[item.id]} />
      {canEdit ? null : <ReadOnlyNotice />}
      <SettingsVersion version={q.data?.version} />
      {q.isLoading ? <Loading /> : keys?.length ? (
        <div className="grid gap-4">
          <SettingsScreenCard screen={item.label} keys={keys} />
          {AFTER[item.id]}
        </div>
      ) : <EmptyState title="Nothing to set here yet" hint="The API returned no settings for this section." />}
      {page ? <p className="mt-4 text-xs text-fg-muted">Every {page.label} section on one page: <Link href={page.href} className="font-medium text-primary">{page.label}</Link>.</p> : null}
    </>
  );
}

export function SettingsSectionBody({ id }: { id: string }) {
  const item = findSettingsItem(id);
  if (!item) return <Card><CardBody><EmptyState title="No such section" hint="Pick a section from the menu." /></CardBody></Card>;
  const custom = CUSTOM[item.id];
  if (custom) return <>{custom()}</>;
  if (item.group && item.screen) return <ScreenSection item={item} />;
  return <Card><CardBody><EmptyState title={item.label} hint="This section has its own page." /></CardBody></Card>;
}

/** Every screen of one registry group at once (the Point of sale, Charges & tax and Security & cash pages). */
export function SettingsGroupBody({ group, title, description, before, after }: { group: string; title: string; description?: string; before?: React.ReactNode; after?: React.ReactNode }) {
  const q = useSettings();
  const g = q.data?.groups[group];
  const canEdit = useCanEdit();
  return (
    <>
      <SectionHeader title={title} description={description} />
      {canEdit ? null : <ReadOnlyNotice />}
      <SettingsVersion version={q.data?.version} />
      {q.isLoading ? <Loading /> : (
        <div className="grid gap-4 xl:grid-cols-2">
          {before}
          {g ? Object.entries(g.screens).map(([screen, keys]) => <SettingsScreenCard key={screen} screen={screen} keys={keys} />) : null}
          {after}
        </div>
      )}
    </>
  );
}
