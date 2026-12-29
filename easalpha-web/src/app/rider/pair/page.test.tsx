import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useRiderStore } from "@/components/rider/store";

// 29 Dec 2026 review: the rider pairing page sent the phone's old device token with POST /devices/pair. The API reads
// a token before anything else, so for a phone that was removed in Admin it answered 401 "This device was removed"
// without looking at the new code, and the phone could not be paired again until its rider found "Unpair phone". The
// till's and the kitchen's pairing pages send no token; neither does this one now.
const router = vi.hoisted(() => ({ replace: vi.fn(), push: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => router, usePathname: () => "/rider/pair" }));
vi.mock("next/link", () => ({ default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => <a href={href} {...rest}>{children}</a> }));
vi.mock("@/components/install-app", () => ({ InstallAppCard: () => null }));

import RiderPairPage from "./page";

const paired = { device_token: "new-device-token", device: { id: "d2", name: "Rider phone 2", kind: "rider" }, business: { id: "biz", name: "Grill" }, branch: { id: "b1", name: "Main" } };
let calls: { url: string; auth: string | null; body: Record<string, unknown> }[] = [];

beforeEach(() => {
  calls = [];
  router.replace.mockReset();
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit) => {
    const auth = new Headers(init.headers).get("Authorization");
    calls.push({ url, auth, body: JSON.parse(String(init.body)) });
    // As the API does: a token is checked first, and a removed phone's token is refused whatever the code.
    if (auth) return new Response(JSON.stringify({ error: { code: "device.revoked", message: "This device was removed" } }), { status: 401 });
    return new Response(JSON.stringify(paired), { status: 200 });
  }));
  // A phone that was paired, then removed in Admin: it still holds its old token.
  useRiderStore.setState({ deviceToken: "removed-device-token", device: { id: "d1", name: "Rider phone 1", kind: "rider" } as never, session: null });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  useRiderStore.setState({ deviceToken: null, device: null, session: null });
});

describe("pairing a rider phone again after it was removed", () => {
  it("sends the new code with no token, and pairs", async () => {
    const user = userEvent.setup();
    render(<RiderPairPage />);
    expect(screen.getByText(/This phone was Rider phone 1/)).toBeTruthy();
    for (const d of "482913") await user.click(screen.getByRole("button", { name: d }));
    await user.click(screen.getByRole("button", { name: "Pair" }));
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/rider/pin"));
    expect(calls).toHaveLength(1);
    expect(calls[0].url).toMatch(/\/devices\/pair$/);
    expect(calls[0].auth).toBeNull();
    expect(calls[0].body).toMatchObject({ pairing_code: "482913", platform: "web-rider" });
    expect(useRiderStore.getState().deviceToken).toBe("new-device-token");
    expect(screen.queryByText("This device was removed")).toBeNull();
  });
});
