import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Session } from "@/lib/types";
import { useAuthStore } from "@/store/auth";
import { useDeviceStore } from "@/store/device";
import { api } from "./api";

// 29 Dec 2026 review: the admin sends the branch picked in the top bar with every call. When that branch is not the
// member's (picked from a list that offered every branch, kept from a sign-in that always started at the main branch,
// or taken away by the owner meanwhile), every call answered 403 "You cannot work at this branch", the picker's own
// list included, until the member signed out and in again.
const session = (refresh: string, branch: string, app = "admin") =>
  ({ access_token: `access-${refresh}`, refresh_token: refresh, app, user: { name: "Bilal" }, membership: { id: "m-1" }, branch: { id: branch }, permissions: [] }) as unknown as Session;

let calls: { url: string; branch: string | null }[] = [];
let allowed: string[] = [];

beforeEach(() => {
  calls = [];
  allowed = ["b-two"];
  localStorage.clear();
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit) => {
    const branch = new Headers(init.headers).get("X-Branch-Id");
    calls.push({ url, branch });
    // A refresh answers with a branch the member may work at (Membership#home_branch on the server).
    if (url.endsWith("/auth/refresh")) return new Response(JSON.stringify(session("A+1", "b-two")), { status: 200 });
    // No branch named: the server moves the session to one of the member's branches.
    if (branch === null || allowed.includes(branch)) return new Response(JSON.stringify({ ok: true }), { status: 200 });
    // The API names the branch it refused (BaseController#resolve_branch): the one this request sent.
    return new Response(JSON.stringify({ error: { code: "branch.not_allowed", message: "You cannot work at this branch", details: { branch_id: branch } } }), { status: 403 });
  }));
});
afterEach(() => {
  vi.unstubAllGlobals();
  useDeviceStore.setState({ session: null, deviceToken: null });
  useAuthStore.setState({ session: null, branchId: null });
});

describe("the admin with a picked branch that is not the member's", () => {
  it("lets go of that branch, takes the one the server gives the session and runs the request again", async () => {
    useAuthStore.setState({ session: session("A", "b-main"), branchId: "b-main" });
    await expect(api("/orders", { auth: "admin" })).resolves.toEqual({ ok: true });
    expect(calls.map((c) => [c.url.replace(/^.*\/api\/v1/, ""), c.branch])).toEqual([["/orders", "b-main"], ["/auth/refresh", null], ["/orders", "b-two"]]);
    expect(useAuthStore.getState().branchId).toBe("b-two");
    expect(useAuthStore.getState().session?.branch?.id).toBe("b-two");
  });

  it("asks once more only: a member with no branch at all still gets the server's words", async () => {
    allowed = [];
    vi.mocked(fetch).mockImplementation(async (url: RequestInfo | URL, init?: RequestInit) => {
      const branch = new Headers(init?.headers).get("X-Branch-Id");
      calls.push({ url: String(url), branch });
      if (String(url).endsWith("/auth/refresh")) return new Response(JSON.stringify(session("A+1", "b-main")), { status: 200 });
      return new Response(JSON.stringify({ error: { code: "branch.not_allowed", message: "You cannot work at this branch", details: { branch_id: branch } } }), { status: 403 });
    });
    useAuthStore.setState({ session: session("A", "b-main"), branchId: "b-main" });
    await expect(api("/orders", { auth: "admin" })).rejects.toMatchObject({ code: "branch.not_allowed", message: "You cannot work at this branch", status: 403 });
    expect(calls.filter((c) => c.url.endsWith("/orders"))).toHaveLength(2);
  });

  it("refreshes once for requests refused together, and keeps a branch picked meanwhile", async () => {
    useAuthStore.setState({ session: session("A", "b-main"), branchId: "b-main" });
    await Promise.all([api("/orders", { auth: "admin" }), api("/me", { auth: "admin" })]);
    expect(calls.filter((c) => c.url.endsWith("/auth/refresh"))).toHaveLength(1);
    expect(useAuthStore.getState().branchId).toBe("b-two");
  });

  it("leaves a till alone: it sells at its device's branch and sends none", async () => {
    vi.mocked(fetch).mockImplementation(async (url: RequestInfo | URL) => {
      calls.push({ url: String(url), branch: null });
      return new Response(JSON.stringify({ error: { code: "branch.not_allowed", message: "You cannot work at this branch", details: { branch_id: "b-main" } } }), { status: 403 });
    });
    useDeviceStore.setState({ deviceToken: "device", session: session("A", "b-main", "pos") });
    await expect(api("/orders", { auth: "pos" })).rejects.toMatchObject({ code: "branch.not_allowed" });
    expect(calls).toHaveLength(1);
  });
});
