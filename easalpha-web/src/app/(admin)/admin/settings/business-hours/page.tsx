"use client";
import { SettingsShell } from "@/components/admin/settings-shell";
import { BusinessHoursSection } from "@/components/admin/settings-sections/business-hours";

export default function BusinessHoursPage() {
  return <SettingsShell active="business-hours"><BusinessHoursSection /></SettingsShell>;
}
