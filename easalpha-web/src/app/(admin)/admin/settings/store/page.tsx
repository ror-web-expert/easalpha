"use client";
import { SettingsShell } from "@/components/admin/settings-shell";
import { StoreProfileSection } from "@/components/admin/settings-sections/store-profile";

// SPEC Store Profile: Store Name, Primary Phone, Secondary Phone, Store Address. Country, currency and time zone moved to
// General, Currency & Region (/admin/settings?s=currency-region) as the spec splits them.
export default function StoreProfilePage() {
  return <SettingsShell active="store-profile"><StoreProfileSection /></SettingsShell>;
}
