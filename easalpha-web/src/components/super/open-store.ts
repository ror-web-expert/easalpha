"use client";
import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { api, errorMessage } from "@/lib/api";
import { formatDateTime } from "@/lib/dates";
import { useAuthStore } from "@/store/auth";
import { toast } from "@/store/toast";
import { useSuperApi } from "./api";
import { composeSupportSession, type MePayload, type SupportTokenResponse } from "./super-helpers";

/**
 * Opens a store's admin panel in a new tab, at once (POST /super/businesses/:id/open): token -> GET /me -> a Session
 * shaped like POST /auth/login -> /admin. `opening` is the id of the store being opened.
 */
export function useOpenStore() {
  const sapi = useSuperApi();
  const qc = useQueryClient();
  const [opening, setOpening] = useState<string | null>(null);
  const openStore = async (business: { id: string; name: string }) => {
    setOpening(business.id);
    // Open the tab synchronously so popup blockers allow it; point it at /admin once the session is stored.
    const win = window.open("about:blank", "_blank");
    try {
      const tok = await sapi<SupportTokenResponse>(`/super/businesses/${business.id}/open`, { method: "POST" });
      const me = await api<MePayload>("/me", { auth: "none", headers: { Authorization: `Bearer ${tok.access_token}` } });
      useAuthStore.getState().setSession(composeSupportSession(tok, me));
      if (win) win.location.href = "/admin"; else window.open("/admin", "_blank");
      toast.success(`${business.name} is open`, `It stays open until ${formatDateTime(tok.expires_at)}.`);
      qc.invalidateQueries({ queryKey: ["super"] });
    } catch (e) {
      win?.close();
      toast.error("Could not open the store", errorMessage(e));
    } finally { setOpening(null); }
  };
  return { openStore, opening };
}
