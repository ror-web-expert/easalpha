"use client";
import Link from "next/link";
import { KeyRound, MonitorSmartphone } from "lucide-react";
import { SettingsShell } from "@/components/admin/settings-shell";
import { SettingsGroupBody } from "@/components/admin/settings-sections";
import { Button, Card, CardBody, CardHeader, CardTitle } from "@/components/ui";

// SPEC Settings > Security & Cash: Change Password, Signed-In Devices, Expense & Report PIN, Cashier PIN, Cashier Drawer.
// The three PIN/drawer cards come from the settings registry; the first two are their own menu items, linked here.

function LinkCard({ title, text, href, icon: Icon }: { title: string; text: string; href: string; icon: typeof KeyRound }) {
  return (
    <Card>
      <CardHeader><CardTitle>{title}</CardTitle><Link href={href}><Button size="sm" variant="secondary"><Icon className="h-4 w-4" /> Open</Button></Link></CardHeader>
      <CardBody className="text-sm text-fg-secondary">{text}</CardBody>
    </Card>
  );
}

export default function SecurityCashSettingsPage() {
  return (
    <SettingsShell activeGroup="Security & cash">
      <SettingsGroupBody group="security_cash" title="Security & cash"
        description="Where the money controls live: your password, who is signed in, separate PINs for expenses, reports and cashier actions, and whether payments land in each cashier's own till."
        before={<>
          <LinkCard title="Change Password" text="Change the password for your own login: current, new and confirm." href="/admin/settings?s=change-password" icon={KeyRound} />
          <LinkCard title="Signed-In Devices" text="My other devices, everyone on this store and the admin staff, each with Sign out." href="/admin/settings?s=signed-in-devices" icon={MonitorSmartphone} />
        </>} />
    </SettingsShell>
  );
}
