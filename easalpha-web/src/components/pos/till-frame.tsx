"use client";
// An admin page opened from the till's dashboard (EASALPHA_POS_SPEC 1.6 and 1.8): the page itself, unchanged, between the
// till's own bars and without the admin's menu. Only the pages of the area the PIN opened show.
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { LayoutGrid, Lock } from "lucide-react";
import { NAV, pageAllows, type NavItem } from "@/components/admin/nav";
import { ModuleGate, PageGuard } from "@/components/admin/sidebar";
import { useModules } from "@/lib/modules";
import { Dialog } from "@/components/ui";
import { cn } from "@/lib/utils";
import { useAuthStore, type TillArea, type TillPage } from "@/store/auth";
import { useCatalogStore } from "@/store/catalog";
import { useDeviceStore } from "@/store/device";
import { settingValue } from "@/lib/pricing";
import { startSync } from "@/lib/sync";
import { useIdleLock } from "@/lib/use-idle-lock";
import { TillBottomBar, TillEmpty, TillTopBar, useNewOrderKey } from "./simple-chrome";

export const TILL_AREAS: Record<TillArea, { title: string; home: string }> = {
  expenses: { title: "Expenses", home: "/admin/expenses" },
  reports: { title: "Reports", home: "/admin/reports" },
  customers: { title: "Customers", home: "/admin/customers" },
  attendance: { title: "Attendance", home: "/admin/payroll/fingerprint" },
  settings: { title: "Settings", home: "/admin/settings" },
};

export function inTillArea(area: TillArea, path: string): boolean {
  const home = TILL_AREAS[area].home;
  return path === home || path.startsWith(`${home}/`);
}

/** The area's pages this session may open, as the admin's menu lists them: there is no menu on the till. */
export function areaPages(area: TillArea, perms: string[] | undefined, modules: Partial<Record<string, boolean>>): NavItem[] {
  const seen = new Set<string>();
  return NAV.flatMap((g) => g.items).filter((it) => {
    if (it.href.includes("#") || seen.has(it.href) || !inTillArea(area, it.href) || !pageAllows(it, perms) || (it.module && !modules[it.module])) return false;
    seen.add(it.href);
    return true;
  });
}

export function TillFrame({ page, children }: { page: TillPage; children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname() ?? "";
  const qc = useQueryClient();
  const opened = useAuthStore((s) => s.session);
  const cashier = useDeviceStore((s) => s.session);
  const lock = useDeviceStore((s) => s.lock);
  const lockMinutes = useDeviceStore((s) => s.lockMinutes);
  const settings = useCatalogStore((s) => s.catalog?.business.settings);
  const area = TILL_AREAS[page.area];
  const modules = useModules();
  const pages = areaPages(page.area, opened?.permissions, modules as unknown as Record<string, boolean>);
  const [list, setList] = useState(false);
  useEffect(() => setList(false), [pathname]);

  useIdleLock(!!cashier, Number(settingValue(settings, "pos.lock_minutes", lockMinutes)), lock);
  // Locked, here or by the idle timer: the PIN screen, and nothing of these pages behind it.
  useEffect(() => { if (!cashier) router.replace("/pos/pin"); }, [cashier, router]);
  // The PIN lasts as long as its token: then the dashboard, which asks for it again.
  const again = useCallback(() => router.replace(page.back ?? `/pos/home?unlock=${page.area}`), [router, page.area, page.back]);
  useEffect(() => {
    if (page.expiresAt === null) return;
    const t = setTimeout(again, Math.max(0, page.expiresAt - Date.now()));
    return () => clearTimeout(t);
  }, [page.expiresAt, again]);
  // Orders taken offline keep going out while a report is read.
  useEffect(() => startSync(), []);
  // What the PIN's holder saw is not left for the next person at this browser.
  useEffect(() => () => { setTimeout(() => { if (!useAuthStore.getState().till) qc.removeQueries({ type: "inactive" }); }, 0); }, [qc]);
  useNewOrderKey(!!cashier);

  if (!cashier) return null;
  return (
    <div className="flex h-dvh flex-col bg-page text-fg">
      <TillTopBar back={page.back} title={area.title} subtitle={opened && opened.membership?.id !== cashier.membership?.id ? `Opened by ${opened.user.name}` : undefined}
        action={pages.length > 1 ? <button type="button" onClick={() => setList(true)} className="flex h-11 items-center gap-2 rounded-[10px] bg-white/16 px-3 text-sm font-bold text-white hover:bg-white/25"><LayoutGrid className="h-[18px] w-[18px]" />All {area.title.toLowerCase()} pages</button> : undefined} />
      <main className="scrollbar-visible min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto w-full max-w-[1800px] px-4 pb-8 pt-4">
          {inTillArea(page.area, pathname) ? <ModuleGate><PageGuard>{children}</PageGuard></ModuleGate>
            : <TillEmpty icon={Lock} title="This page opens in the admin panel" hint={`On the till, this PIN opens ${area.title} only. Sign in to the admin panel to see it.`} />}
        </div>
      </main>
      <TillBottomBar keys={[["F1", "New order"]]} />
      <Dialog open={list} onClose={() => setList(false)} title={`${area.title} pages`} size="lg" icon={<LayoutGrid className="h-6 w-6" />}>
        <nav aria-label={`${area.title} pages`} className="grid grid-cols-2 gap-2 pb-4 sm:grid-cols-3">
          {pages.map((it) => (
            <Link key={it.href} href={it.href} onClick={() => setList(false)} aria-current={it.href === pathname ? "page" : undefined}
              className={cn("flex min-h-14 items-center gap-2.5 rounded-[10px] border px-3 py-2 text-sm font-semibold", it.href === pathname ? "border-teal-700 bg-teal-100 text-teal-900" : "border-border bg-high hover:border-teal-700")}>
              <it.icon className="h-5 w-5 shrink-0 text-teal-700 dark:text-teal-300" />{it.label}
            </Link>
          ))}
        </nav>
      </Dialog>
    </div>
  );
}
