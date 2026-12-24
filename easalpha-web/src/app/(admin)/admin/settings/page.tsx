"use client";
import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { DEFAULT_SETTINGS_ITEM, SettingsShell } from "@/components/admin/settings-shell";
import { SettingsSectionBody } from "@/components/admin/settings-sections";
import { Loading } from "@/components/ui";

// ARFAPOS Store Settings (24 Dec 2026): all store settings behind one left menu; ?s=<item> picks the section whose
// fields show on the right with one Save. Items with their own route (Store Profile, Branding, ...) open there inside
// the same shell.
export default function SettingsOverviewPage() {
  return <Suspense fallback={<Loading />}><SettingsOverview /></Suspense>;
}

function SettingsOverview() {
  const id = useSearchParams().get("s") || DEFAULT_SETTINGS_ITEM;
  return <SettingsShell active={id}><SettingsSectionBody id={id} /></SettingsShell>;
}
