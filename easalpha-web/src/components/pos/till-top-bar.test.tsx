import { act, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useSyncStore } from "@/store/sync";
import { TillTopBar } from "./simple-chrome";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }) }));

// 31 Dec 2026 audit: an order the server refused left the simple till reading only "Online".
describe("the simple till's top bar", () => {
  beforeEach(() => act(() => useSyncStore.setState({ status: "online", pending: 0, attention: 0, lastError: null })));

  it("says nothing but Online when all is sent", () => {
    render(<TillTopBar title="Orders" />);
    expect(screen.getByText("Online")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /attention|Sync problem/ })).toBeNull();
    expect(screen.getByRole("link", { name: "Dashboard" })).toHaveAttribute("href", "/pos/home");
    expect(screen.getByRole("heading", { name: "Orders" })).toBeInTheDocument();
  });
  it("links to the refused records", () => {
    useSyncStore.setState({ attention: 2 });
    render(<TillTopBar title="Orders" />);
    expect(screen.getByRole("link", { name: /2 need attention/ })).toHaveAttribute("href", "/pos/attention");
  });
  it("names a push the server refused as a whole", () => {
    useSyncStore.setState({ lastError: "This till was revoked" });
    render(<TillTopBar title="Orders" />);
    expect(screen.getByRole("link", { name: /Sync problem/ })).toBeInTheDocument();
  });
  it("says offline that other tills' orders do not show, and how many wait to be sent", () => {
    useSyncStore.setState({ status: "offline", pending: 3 });
    render(<TillTopBar title="Orders" />);
    expect(screen.getByText(/Offline · 3 to send/)).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("other tills do not show");
  });
});
