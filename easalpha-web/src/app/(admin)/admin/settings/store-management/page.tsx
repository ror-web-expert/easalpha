"use client";
import { SettingsShell } from "@/components/admin/settings-shell";
import { StoreManagementSection } from "@/components/admin/settings-sections/store-management";

// ARFAPOS Store Settings (24 Dec 2026): every settings route renders inside the one left-menu shell with its item selected.
export default function BranchesPage() {
  return <SettingsShell active="store-management"><StoreManagementSection /></SettingsShell>;
}
