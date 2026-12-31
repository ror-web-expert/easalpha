"use client";
import { useAuthStore } from "@/store/auth";
import { useDeviceStore } from "@/store/device";
import type { Session } from "@/lib/types";
import { attachApprovalCodes } from "@/lib/approval-codes";
import { forgetStashes, restashSession } from "@/lib/session-stash";

export const API_URL = (process.env.NEXT_PUBLIC_API_URL || "http://localhost:3001/api/v1").replace(/\/$/, "");
// Accepts http(s) or ws(s); the socket always opens on ws(s) so the value can be written either way.
export const CABLE_URL = (process.env.NEXT_PUBLIC_CABLE_URL || API_URL.replace(/\/api\/v1$/, "") + "/cable").replace(/^http/, "ws");

export class ApiError extends Error {
  code: string;
  status: number;
  details?: unknown;
  constructor(code: string, message: string, status: number, details?: unknown) {
    super(message);
    this.name = "ApiError";
    this.code = code;
    this.status = status;
    this.details = details;
  }
  get isNetwork() { return this.status === 0; }
}

export type AuthArea = "admin" | "pos" | "device" | "none";

export interface RequestOptions {
  method?: "GET" | "POST" | "PATCH" | "PUT" | "DELETE";
  body?: unknown;
  query?: Record<string, string | number | boolean | null | undefined>;
  /** Which token to send. "auto" picks by the current route. */
  auth?: AuthArea | "auto";
  /** A short session's own token (the PIN on the till's Settings), sent in place of the signed-in one. */
  bearer?: string;
  headers?: Record<string, string>;
  signal?: AbortSignal;
  timeoutMs?: number;
}

function areaFromPath(): AuthArea {
  if (typeof window === "undefined") return "none";
  const p = window.location.pathname;
  if (p.startsWith("/pos")) return "pos";
  if (p.startsWith("/kitchen") || p.startsWith("/token") || p.startsWith("/queue") || p.startsWith("/canteen")) {
    const d = useDeviceStore.getState();
    if (d.session?.access_token) return "pos";
    // A till or tablet's own token opens the queue and token lists only: a manager logged in here comes first, as in
    // the kitchen screens' useKitchenToken (final round, contracts#7).
    const adminFirst = ["till", "tablet"].includes(d.device?.kind ?? "") && !!useAuthStore.getState().session?.access_token;
    if (d.deviceToken && !adminFirst) return "pos";
    return "admin";
  }
  return "admin";
}

interface Principal { token: string | null; refresh: string | null; branchId: string | null; kind: AuthArea }

function principalFor(area: AuthArea): Principal {
  if (area === "admin") {
    const s = useAuthStore.getState();
    // Customers and Attendance opened from the till run on the cashier's own sign-in, which renews itself.
    if (s.till && s.till.expiresAt === null) return principalFor("pos");
    return { token: s.session?.access_token ?? null, refresh: s.session?.refresh_token ?? null, branchId: s.branchId, kind: "admin" };
  }
  if (area === "pos") {
    const d = useDeviceStore.getState();
    if (d.session?.access_token) return { token: d.session.access_token, refresh: d.session.refresh_token, branchId: null, kind: "pos" };
    return { token: d.deviceToken, refresh: null, branchId: null, kind: "device" };
  }
  if (area === "device") return { token: useDeviceStore.getState().deviceToken, refresh: null, branchId: null, kind: "device" };
  return { token: null, refresh: null, branchId: null, kind: "none" };
}

// ---- Token refresh, one session across tabs (review R28) ----
// A refresh token is spent when used, and every tab of the till (or of the admin) starts from the same saved session.
// So a tab takes the new pair another tab saved (the storage event), and refreshes with the newest pair saved for the
// person signed in; two tabs refreshing at the same instant both get the same pair back (the API's replay window).
type SessionArea = "admin" | "pos";
const sessionStore = (kind: SessionArea) => (kind === "admin" ? useAuthStore : useDeviceStore);
const storageKey = (kind: SessionArea) => sessionStore(kind).persist.getOptions().name;

/** The session this browser has saved for the area: whichever tab changed it last wrote it. */
function savedSession(kind: SessionArea): Session | null {
  try {
    const raw = localStorage.getItem(storageKey(kind) ?? "");
    return raw ? ((JSON.parse(raw) as { state?: { session?: Session | null } }).state?.session ?? null) : null;
  } catch {
    return null;
  }
}

/** A refreshed session into this tab. The admin keeps the branch picked in the top bar (the refresh answers with the main branch). */
function applySession(kind: SessionArea, s: Session) {
  if (kind === "admin") useAuthStore.setState((st) => ({ session: s, branchId: st.branchId ?? s.branch?.id ?? null }));
  else useDeviceStore.getState().setSession(s);
}

/**
 * Takes the pair another tab saved when it is for the person signed in here (same membership and app) and newer than
 * ours. A tab that locked or signed out, or another cashier's sign-in, changes nothing here. True when ours changed.
 */
export function adoptSavedSession(kind: SessionArea): boolean {
  if (kind === "admin" && useAuthStore.getState().till) return false; // a PIN's session is not the saved login
  const mine = sessionStore(kind).getState().session;
  const saved = savedSession(kind);
  if (!mine || !saved?.refresh_token || saved.membership?.id !== mine.membership?.id || saved.app !== mine.app || saved.refresh_token === mine.refresh_token) return false;
  applySession(kind, saved);
  return true;
}

/** Follows the pair other tabs of this browser save. Mounted once, by Providers; returns the unsubscribe. */
export function shareSessionAcrossTabs(): () => void {
  if (typeof window === "undefined") return () => {};
  const onStorage = (e: StorageEvent) => {
    for (const kind of ["admin", "pos"] as const) if (e.key && e.key === storageKey(kind)) adoptSavedSession(kind);
  };
  window.addEventListener("storage", onStorage);
  return () => window.removeEventListener("storage", onStorage);
}

/**
 * What a refresh came to: ok (new tokens applied), refused (the server said the session is over, or there was no
 * refresh token to send), or network (the server could not be reached, or answered with something other than a
 * refusal). A5 (22 Dec 2026): a till once locked itself with an "Offline" banner because a background call hit a 401
 * while the link was down and the refresh's network failure was read as a refusal. Only a refusal locks the till now.
 */
type RefreshOutcome = "ok" | "refused" | "network";
const refreshing: Partial<Record<SessionArea, Promise<RefreshOutcome>>> = {};

function refreshSession(kind: SessionArea): Promise<RefreshOutcome> {
  const running = refreshing[kind];
  if (running) return running;
  const run = (async (): Promise<RefreshOutcome> => {
    try {
      // Another tab may have spent the token this one holds: refresh with the newest pair saved for this person.
      adoptSavedSession(kind);
      const token = sessionStore(kind).getState().session?.refresh_token;
      if (!token) return "refused";
      const res = await fetch(`${API_URL}/auth/refresh`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ refresh_token: token }) });
      if (res.status === 401 || res.status === 403) {
        // The server says this till session is over: its copy for the offline unlock goes with it (K5).
        if (kind === "pos") forgetStashes([sessionStore(kind).getState().session?.membership?.id]);
        return "refused";
      }
      if (!res.ok) return "network";
      const next = (await res.json()) as Session;
      applySession(kind, next);
      // The offline unlock's copy of this session takes the new tokens (K5).
      if (kind === "pos") void restashSession(next, useDeviceStore.getState().device?.id).catch(() => {});
      return "ok";
    } catch {
      return "network";
    }
    // .finally runs after the promise is stored below, even when it settled at once (no token): a refresh that ended is
    // never handed to the next caller.
  })().finally(() => { delete refreshing[kind]; });
  refreshing[kind] = run;
  return run;
}

/** The branch a 403 branch.not_allowed is about, when the API says (the branch the request works at was refused). */
function refusedBranch(details: unknown): string | null {
  const id = (details as { branch_id?: unknown } | null | undefined)?.branch_id;
  return typeof id === "string" ? id : null;
}

function buildQuery(q?: RequestOptions["query"]) {
  if (!q) return "";
  const params = new URLSearchParams();
  for (const [k, v] of Object.entries(q)) {
    if (v === undefined || v === null || v === "") continue;
    params.set(k, String(v));
  }
  const s = params.toString();
  return s ? `?${s}` : "";
}

export async function api<T = unknown>(path: string, opts: RequestOptions = {}): Promise<T> {
  const area: AuthArea = !opts.auth || opts.auth === "auto" ? areaFromPath() : opts.auth;
  const attempt = async (retry: boolean): Promise<T> => {
    const p: Principal = opts.bearer ? { token: opts.bearer, refresh: null, branchId: null, kind: "none" } : principalFor(area);
    const headers: Record<string, string> = { Accept: "application/json", ...(opts.headers ?? {}) };
    if (opts.body !== undefined) headers["Content-Type"] = "application/json";
    if (p.token) headers.Authorization = `Bearer ${p.token}`;
    if (p.branchId && p.kind === "admin") headers["X-Branch-Id"] = p.branchId;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), opts.timeoutMs ?? 20000);
    opts.signal?.addEventListener("abort", () => controller.abort());
    let res: Response;
    try {
      res = await fetch(`${API_URL}${path}${buildQuery(opts.query)}`, {
        method: opts.method ?? "GET",
        headers,
        // A manager PIN being tried in the approval dialog takes the codes it approves along (lib/approval-codes.ts).
        body: opts.body !== undefined ? JSON.stringify(attachApprovalCodes(opts.body)) : undefined,
        signal: controller.signal,
      });
    } catch (e) {
      clearTimeout(timer);
      throw new ApiError("network", e instanceof Error && e.name === "AbortError" ? "Request timed out" : "Cannot reach the server", 0);
    }
    clearTimeout(timer);
    if (res.status === 204) return undefined as T;
    const text = await res.text();
    let data: unknown = null;
    try { data = text ? JSON.parse(text) : null; } catch { data = null; }
    if (res.ok) return data as T;
    const err = (data as { error?: { code?: string; message?: string; details?: unknown } } | null)?.error;
    if (res.status === 401 && retry && p.refresh && (p.kind === "admin" || p.kind === "pos")) {
      const outcome = await refreshSession(p.kind);
      if (outcome === "ok") return attempt(false);
      // The refresh could not reach the server: the session may well be fine, so the caller sees a network error
      // (the till shows Offline and keeps working) and nobody is signed out.
      if (outcome === "network") { throw new ApiError("network", "Cannot reach the server", 0); }
      if (p.kind === "admin") useAuthStore.getState().clear();
      else useDeviceStore.getState().lock();
    }
    // 29 Dec 2026 review: the branch picked in the top bar is not this member's (kept from a sign-in that always started
    // at the main branch, picked from a list that offered every branch, or taken away by the owner since). Every call
    // then answered 403, the picker's own list too, until they signed out and in. Let go of that branch, take the one
    // the server gives the session (a refresh answers with a branch of theirs) and ask once more.
    // Only when the refusal is about the branch this request named (details.branch_id, from the API's resolve_branch).
    // An order or a purchase order of another branch, opened from a customer's or a supplier's list, is refused with
    // the same code while the picked branch is fine: letting go of the branch there moved the member to another branch
    // without a word, and their next save landed in it (29 Dec 2026 check).
    if (res.status === 403 && err?.code === "branch.not_allowed" && retry && p.kind === "admin" && p.branchId && refusedBranch(err.details) === p.branchId) {
      const mine = useAuthStore.getState().branchId === p.branchId;
      if (mine) useAuthStore.getState().setBranch(null);
      if (mine && p.refresh) await refreshSession("admin");
      else await refreshing.admin; // a request refused beside this one is already asking
      // Only a read is asked again. A save is not sent again at another branch: the member reads why, sees where
      // they work now and decides (an expense typed for one branch was saved in another).
      if ((opts.method ?? "GET") === "GET") return attempt(false);
      const now = useAuthStore.getState();
      const moved = now.branchId && now.branchId !== p.branchId && now.session?.branch?.id === now.branchId ? now.session.branch.name : null;
      const said = err.message ?? "You cannot work at this branch";
      throw new ApiError("branch.not_allowed", moved ? `${said}. You are now at ${moved}: check and save again.` : said, 403, err.details);
    }
    throw new ApiError(err?.code ?? `http_${res.status}`, err?.message ?? res.statusText ?? "Request failed", res.status, err?.details);
  };
  return attempt(true);
}

export function errorMessage(e: unknown): string {
  if (e instanceof ApiError) return e.message;
  if (e instanceof Error) return e.message;
  return "Something went wrong";
}

export function errorCode(e: unknown): string {
  return e instanceof ApiError ? e.code : "unknown";
}

export const needsApproval = (e: unknown) => e instanceof ApiError && (e.code === "approval.required" || e.code === "permission.denied" || e.code === "approval.invalid");
