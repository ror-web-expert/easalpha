"use client";
// ARFAPOS Fingerprint Attendance (24 Dec 2026): Total scans, Currently in, Checked out, Not checked in and Late above
// the tabs (Today, Sessions, Scan Log, Ledger, Enrolled, Reports, Leave, Holidays, Employee Rules, Defaults), a
// Search box that narrows the Today tab by name, and Refresh. One hub under Payroll > Fingerprint; ?tab= deep-links a tab.
import { Suspense, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Fingerprint, RefreshCw } from "lucide-react";
import { api } from "@/lib/api";
import type { AttendanceToday } from "@/lib/types";
import { Cards, FilterBar, PageHeader, SearchInput } from "@/components/admin/page";
import { counterCards, deriveCounters } from "@/components/admin/payroll-helpers";
import { EmployeeSelect, PayrollGuard, useBusinessHours } from "@/components/admin/payroll-shared";
import { AttendanceReportsTab, EnrolledTab, LedgerTab, ScanLogTab, SessionsTab, TodayTab } from "@/components/admin/payroll-attendance";
import { HolidaysTab, LeaveTab } from "@/components/admin/payroll-leave";
import { DefaultRulesForm, EmployeeRulesForm } from "@/components/admin/payroll-rules-form";
import { Button, Loading, SummaryCard, Tabs } from "@/components/ui";
const ATTENDANCE_KEYS = ["attendance_today", "attendance_sessions", "attendance_scans", "attendance_ledger", "attendance_reports", "attendance_enrolled", "payroll_ledger"];

const TABS = [
  { value: "today", label: "Today" }, { value: "sessions", label: "Sessions" }, { value: "scans", label: "Scan Log" }, { value: "ledger", label: "Ledger" }, { value: "enrolled", label: "Enrolled" },
  { value: "reports", label: "Reports" }, { value: "leave", label: "Leave" }, { value: "holidays", label: "Holidays" }, { value: "employee-rules", label: "Employee Rules" }, { value: "defaults", label: "Defaults" },
] as const;
type Tab = (typeof TABS)[number]["value"];
const isTab = (v: string | null): v is Tab => TABS.some((t) => t.value === v);

function EmployeeRulesTab() {
  const [employee, setEmployee] = useState("");
  const hours = useBusinessHours();
  return (
    <>
      <FilterBar><EmployeeSelect value={employee} onChange={setEmployee} autoSelectFirst /><span className="text-sm text-fg-secondary">Per-employee rules override the business defaults.</span></FilterBar>
      {employee ? <EmployeeRulesForm employeeId={employee} businessHours={hours} /> : <Loading />}
    </>
  );
}

function AttendanceHub() {
  const params = useSearchParams();
  const router = useRouter();
  const fromUrl = params.get("tab");
  const [tab, setTab] = useState<Tab>(isTab(fromUrl) ? fromUrl : "today");
  useEffect(() => { if (isTab(fromUrl) && fromUrl !== tab) setTab(fromUrl); }, [fromUrl]); // eslint-disable-line react-hooks/exhaustive-deps
  const hours = useBusinessHours();
  const qc = useQueryClient();
  const [search, setSearch] = useState("");
  const today = useQuery({ queryKey: ["attendance_today", ""], queryFn: () => api<AttendanceToday>("/attendance/today"), refetchInterval: 30000 });
  const counters = today.data ? (today.data.counters ?? deriveCounters(today.data.data, today.data.not_checked_in.length)) : null;
  const refresh = () => ATTENDANCE_KEYS.forEach((k) => qc.invalidateQueries({ queryKey: [k] }));
  const change = (t: Tab) => { setTab(t); router.replace(`/admin/payroll/fingerprint?tab=${t}`, { scroll: false }); };
  return (
    <>
      <PageHeader icon={Fingerprint} title="Fingerprint Attendance" description={`Attendance, enrollment and tracking from a fingerprint kiosk. The scanner counts the days and payroll prices them. Business hours${hours ? ` (${hours})` : ""} are the last fallback for a shift start.`}
        actions={<Button variant="outline" onClick={refresh} loading={today.isFetching && !today.isLoading}><RefreshCw className="h-4 w-4" /> Refresh</Button>} />
      <Cards>
        {counterCards(counters).map((c) => <SummaryCard key={c.key} label={c.label} value={c.value} tone={c.tone} />)}
      </Cards>
      <FilterBar>
        <Tabs value={tab} onChange={change} items={TABS.map((t) => ({ value: t.value, label: t.label }))} />
        <SearchInput value={search} onChange={setSearch} placeholder="Search employee" className="ml-auto" />
      </FilterBar>
      {tab === "today" ? <TodayTab search={search} hideCounters /> : null}
      {tab === "sessions" ? <SessionsTab /> : null}
      {tab === "scans" ? <ScanLogTab /> : null}
      {tab === "ledger" ? <LedgerTab /> : null}
      {tab === "enrolled" ? <EnrolledTab /> : null}
      {tab === "reports" ? <AttendanceReportsTab /> : null}
      {tab === "leave" ? <LeaveTab /> : null}
      {tab === "holidays" ? <HolidaysTab /> : null}
      {tab === "employee-rules" ? <EmployeeRulesTab /> : null}
      {tab === "defaults" ? <DefaultRulesForm businessHours={hours} /> : null}
    </>
  );
}

export default function FingerprintPage() {
  return <PayrollGuard><Suspense fallback={<Loading />}><AttendanceHub /></Suspense></PayrollGuard>;
}
