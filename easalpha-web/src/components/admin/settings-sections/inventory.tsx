"use client";
import Link from "next/link";
import { Eraser, Warehouse } from "lucide-react";
import { useSections } from "@/components/admin/stock";
import { SectionHeader } from "@/components/admin/settings-shell";
import { Badge, Button, Card, CardBody, EmptyRow, Loading, Table, TBody, TD, TH, THead, TR } from "@/components/ui";

// ARFAPOS Inventory settings (24 Dec 2026): Sections (the list with System and COGS Primary badges) and Reset Stock,
// which keeps EasAlpha's flow: a manager PIN and a posted adjustment document on the Inventory Settings page.

export function SectionsSection() {
  const sections = useSections();
  return (
    <>
      <SectionHeader icon={Warehouse} title="Sections" description="The places stock is held: kitchen, warehouse, a tuck shop. The COGS Primary section is where sales deduct from first."
        actions={<Link href="/admin/inventory/sections"><Button><Warehouse className="h-4 w-4" /> Manage sections</Button></Link>} />
      {sections.isLoading ? <Loading /> : (
        <Table>
          <THead><tr><TH>Section</TH><TH>Slug</TH><TH>Badges</TH><TH right>Order</TH></tr></THead>
          <TBody>
            {sections.data?.length ? sections.data.map((s) => (
              <TR key={s.id}>
                <TD className="font-medium">{s.name}</TD>
                <TD className="font-mono text-xs text-fg-muted">{s.slug}</TD>
                <TD className="space-x-1">
                  {s.is_system ? <Badge variant="neutral">System</Badge> : null}
                  {s.cogs_primary ? <Badge variant="primary">COGS Primary</Badge> : null}
                  {s.is_default ? <Badge variant="info">Default</Badge> : null}
                </TD>
                <TD right className="tabular">{s.sort_order}</TD>
              </TR>
            )) : <EmptyRow colSpan={4}>No sections yet.</EmptyRow>}
          </TBody>
        </Table>
      )}
    </>
  );
}

export function ResetStockSection() {
  return (
    <>
      <SectionHeader icon={Eraser} title="Reset Stock" description="Zeroes every level in a section (or the whole branch) through a posted adjustment document dated today, so the ledger keeps the trail and nothing is deleted." />
      <Card className="border-danger/40">
        <CardBody className="space-y-3 text-sm text-fg-secondary">
          <p>A manager PIN is asked for before anything is posted. The reset lives with the other stock rules on the Inventory Settings page.</p>
          <Link href="/admin/inventory/settings"><Button variant="destructive"><Eraser className="h-4 w-4" /> Open Reset Stock</Button></Link>
        </CardBody>
      </Card>
    </>
  );
}
