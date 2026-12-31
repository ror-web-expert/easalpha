"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { lastTillArea, lastTillBack, useAuthStore } from "@/store/auth";
import { AdminShell } from "@/components/admin/sidebar";
import { TillFrame } from "@/components/pos/till-frame";
import { Loading } from "@/components/ui";

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const hydrated = useAuthStore((s) => s.hydrated);
  const session = useAuthStore((s) => s.session);
  const till = useAuthStore((s) => s.till);
  // A page the till had open (reloaded, or its PIN ran out) goes back to the dashboard (or to the Settings tab it came from), never to the login page.
  const [fromTill] = useState(lastTillArea);
  const [back] = useState(lastTillBack);
  const backToTill = !till && !!fromTill;
  useEffect(() => {
    if (backToTill) router.replace(back ?? `/pos/home?unlock=${fromTill}`);
    else if (hydrated && !session) router.replace("/login");
  }, [hydrated, session, router, backToTill, fromTill, back]);
  if (backToTill || !hydrated || !session) return <Loading />;
  if (till) return <TillFrame page={till}>{children}</TillFrame>;
  return <AdminShell>{children}</AdminShell>;
}
