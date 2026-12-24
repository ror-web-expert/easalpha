"use client";
import { SettingsShell } from "@/components/admin/settings-shell";
import { SettingsGroupBody } from "@/components/admin/settings-sections";

// SPEC Settings > Charges & Tax: Service Charge, Delivery Charge, PRA e-IMS (plus EasAlpha's Tax switch), every card at once.
export default function ChargesTaxSettingsPage() {
  return (
    <SettingsShell activeGroup="Charges & tax">
      <SettingsGroupBody group="charges_tax" title="Charges & tax" description="Default service and delivery charges pre-filled on the POS, cash rounding, and the PRA e-IMS registration used for tax invoices." />
    </SettingsShell>
  );
}
