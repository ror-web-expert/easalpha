import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Session } from "@/lib/types";
import { useAuthStore } from "@/store/auth";
import { api } from "./api";

// 29 Dec 2026 check: the admin answered every 403 branch.not_allowed by letting go of the branch picked in the top bar,
// refreshing the session and asking again (api-branch.test.ts). The order and purchasing guards refuse one record of
// another branch with the same code while the picked branch is fine: a manager of Main and Branch Two, working at
// Branch Two, clicked an order of Branch Three in a customer's list and was moved to Main without a word, and the
// expense he typed next was saved at Main. And a save refused for its branch was sent again at another branch.
// The refusal that is about the request's own branch now names it (details.branch_id); only that one moves the member,
// and only a read is asked again.
const session = (refresh: string, branch: string, name = branch) =>
  ({ access_token: `access-${refresh}`, refresh_token: refresh, app: "admin", user: { name: "Bilal" }, membership: { id: "m-1" }, branch: { id: branch, name }, permissions: [] }) as unknown as Session;
const refused = (message: string, details?: unknown) => new Response(JSON.stringify({ error: { code: "branch.not_allowed", message, details } }), { status: 403 });

let calls: { url: string; method: string; branch: string | null }[] = [];
let recordDetails: unknown;

beforeEach(() => {
  calls = [];
  recordDetails = undefined;
  localStorage.clear();
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit) => {
    const branch = new Headers(init.headers).get("X-Branch-Id");
    calls.push({ url: url.replace(/^.*\/api\/v1/, ""), method: init.method ?? "GET", branch });
    // The member works at Main and Branch Two, not Three: a refresh answers Main (Membership#home_branch).
    if (url.endsWith("/auth/refresh")) return new Response(JSON.stringify(session("A+1", "b-main", "Main")), { status: 200 });
    // OrderBranchGuard, PurchasingBranchGuard: the record is Branch Three's. The branch the request works at is fine.
    if (url.includes("/orders/order-of-three")) return refused("This order belongs to a branch you do not work at", recordDetails);
    // BaseController#resolve_branch: the branch the request named is not the member's, and the answer names it.
    if (branch === "b-three") return refused("You cannot work at this branch", { branch_id: "b-three" });
    return new Response(JSON.stringify({ ok: true, at: branch }), { status: 200 });
  }));
});
afterEach(() => { vi.unstubAllGlobals(); useAuthStore.setState({ session: null, branchId: null }); });

describe("a record of another branch, refused while a branch of the member's is picked", () => {
  it("shows the refusal once, leaves the picked branch alone, and the next save lands where the member works", async () => {
    useAuthStore.setState({ session: session("A", "b-main", "Main"), branchId: "b-two" });
    await expect(api("/orders/order-of-three", { auth: "admin" })).rejects.toMatchObject({ code: "branch.not_allowed", message: "This order belongs to a branch you do not work at", status: 403 });
    expect(calls).toEqual([{ url: "/orders/order-of-three", method: "GET", branch: "b-two" }]);
    expect(useAuthStore.getState().branchId).toBe("b-two");
    await expect(api<{ at: string }>("/expenses", { auth: "admin", method: "POST", body: { amount_minor: 500000 } })).resolves.toMatchObject({ at: "b-two" });
  });

  it("stays put as well when the refusal names a branch other than the one the request worked at", async () => {
    recordDetails = { branch_id: "b-three" }; // the record's own branch, should a guard ever say it
    useAuthStore.setState({ session: session("A", "b-main", "Main"), branchId: "b-two" });
    await expect(api("/orders/order-of-three", { auth: "admin" })).rejects.toMatchObject({ code: "branch.not_allowed" });
    expect(calls).toHaveLength(1);
    expect(useAuthStore.getState().branchId).toBe("b-two");
  });
});

describe("a save refused because the picked branch is not the member's", () => {
  it("is not sent again at another branch: the member is moved, and reads why and where they are now", async () => {
    useAuthStore.setState({ session: session("A", "b-three", "Branch Three"), branchId: "b-three" });
    await expect(api("/expenses", { auth: "admin", method: "POST", body: { amount_minor: 500000, note: "Branch Three rent" } }))
      .rejects.toMatchObject({ code: "branch.not_allowed", status: 403, message: "You cannot work at this branch. You are now at Main: check and save again." });
    expect(calls).toEqual([{ url: "/expenses", method: "POST", branch: "b-three" }, { url: "/auth/refresh", method: "POST", branch: null }]);
    expect(useAuthStore.getState().branchId).toBe("b-main");
  });

  it("still asks a read again at the member's branch", async () => {
    useAuthStore.setState({ session: session("A", "b-three", "Branch Three"), branchId: "b-three" });
    await expect(api<{ at: string }>("/expenses", { auth: "admin" })).resolves.toMatchObject({ at: "b-main" });
    expect(calls.map((c) => [c.url, c.branch])).toEqual([["/expenses", "b-three"], ["/auth/refresh", null], ["/expenses", "b-main"]]);
  });
});
