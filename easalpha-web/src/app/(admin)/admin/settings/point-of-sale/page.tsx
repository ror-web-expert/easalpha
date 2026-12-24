"use client";
import { SettingsShell } from "@/components/admin/settings-shell";
import { SettingsGroupBody } from "@/components/admin/settings-sections";
import { ScannerTestCard } from "@/components/admin/scanner-test-card";

// SPEC Settings > Point of Sale: every card of the group on one page; each is also its own item in the left menu.
export default function PointOfSaleSettingsPage() {
  return (
    <SettingsShell activeGroup="Point of sale">
      <SettingsGroupBody group="point_of_sale" title="Point of sale" description="How the tills behave: customer rules, order flow, alerts, receipt branding and printing. Tills pick these up on the next sync." after={<ScannerTestCard />} />
    </SettingsShell>
  );
}
