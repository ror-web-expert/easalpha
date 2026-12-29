import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Session } from "@/lib/types";
import { useAuthStore } from "@/store/auth";
import { api } from "./api";

// 29 Dec 2026 review: a 403 branch.not_allowed means the branch picked in the top bar is not this member's, and the
// admin answers it by letting go of that branch and refreshing the session (api-branch.test.ts). The stock endpoints
// refused a document or a section of another branch with the same code, so opening or voiding such a document quietly
// moved the member to another of their branches, and the refused request was sent twice. Those refusals carry a code
// of their own, branch.record_not_allowed: the branch stays, nothing is asked again, the user reads the message.
const session = (refresh: string, branch: string) =>
  ({ access_token: `access-${refresh}`, refresh_token: refresh, app: "admin", user: { name: "Bilal" }, membership: { id: "m-1" }, branch: { id: branch }, permissions: [] }) as unknown as Session;

let calls: { url: string; method: string; branch: string | null }[] = [];

beforeEach(() => {
  calls = [];
  localStorage.clear();
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit) => {
    const branch = new Headers(init.headers).get("X-Branch-Id");
    calls.push({ url: url.replace(/^.*\/api\/v1/, ""), method: init.method ?? "GET", branch });
    // The member works at Two and Three; a refresh would answer with Two, the first of them.
    if (url.endsWith("/auth/refresh")) return new Response(JSON.stringify(session("A+1", "b-two")), { status: 200 });
    // A transfer that left branch One: only One takes it back (StockDocumentsController#branch_guard!).
    if (url.includes("/stock_documents/trf-from-one")) return new Response(JSON.stringify({ error: { code: "branch.record_not_allowed", message: "This document moves stock at a branch you do not work at" } }), { status: 403 });
    return new Response(JSON.stringify({ ok: true, at: branch }), { status: 200 });
  }));
});
afterEach(() => { vi.unstubAllGlobals(); useAuthStore.setState({ session: null, branchId: null }); });

describe("a stock document of another branch, refused while a branch of the member's is picked", () => {
  it("shows the refusal once and leaves the picked branch as it is", async () => {
    useAuthStore.setState({ session: session("A", "b-two"), branchId: "b-three" });
    await expect(api("/stock_documents/trf-from-one/cancel", { auth: "admin", method: "POST", body: { reason: "no" } }))
      .rejects.toMatchObject({ code: "branch.record_not_allowed", message: "This document moves stock at a branch you do not work at", status: 403 });
    expect(calls).toEqual([{ url: "/stock_documents/trf-from-one/cancel", method: "POST", branch: "b-three" }]);
    expect(useAuthStore.getState().branchId).toBe("b-three");
    // The next thing the member writes still lands at the branch they picked.
    await expect(api<{ at: string }>("/stock_documents", { auth: "admin", method: "POST", body: { kind: "waste" } })).resolves.toMatchObject({ at: "b-three" });
  });
});
