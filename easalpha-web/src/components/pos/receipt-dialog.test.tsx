import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { Receipt } from "@/lib/types";
import { api } from "@/lib/api";
import { toast } from "@/store/toast";

vi.mock("qrcode", () => ({ default: { toDataURL: async () => "data:image/png;base64," } }));
vi.mock("@/components/admin/barcode-labels", () => ({ loadSymbol: async () => ({ kind: "text" }), svgDataUrl: () => "", symbolSvg: () => "" }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }) }));
vi.mock("@/lib/api", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/lib/api")>()), api: vi.fn() }));
vi.mock("@/store/toast", () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }));
vi.mock("./review-card", () => ({ ReviewCard: () => null }));

import { ReceiptDialog } from "./receipt-dialog";

const receipt = {
  receipt_number: "R-0007", duplicate: false, printed_at: "2026-12-29T12:00:00Z",
  business: { name: "Karachi Grill", legal_name: null, phone: "021-1111111", logo_key: null, currency: "PKR" },
  branch: { name: "DHA", address: null, city: null, phone: null, tax_registration: {} },
  header: null, footer: null, language: "en", paper: "80",
  order: { id: "o1", serial: 42, label: "A-42", order_type: "takeaway", table: null, business_day: "2026-12-29", placed_at: null, paid_at: "2026-12-29T12:00:00Z", cashier: "Ali", customer: null, guest_name: null },
  lines: [{ name: "Karahi", quantity: "1", unit_price_minor: 117700, modifiers: [], line_total_minor: 117700, discount_minor: 0, notes: null }],
  totals: { subtotal_minor: 117700, discount_minor: 0, service_charge_minor: 0, tax_minor: 0, tax_lines: [], delivery_charge_minor: 0, rounding_minor: 0, tip_minor: 0, total_minor: 117700, paid_minor: 117700, due_minor: 0 },
  payments: [{ method: "cash", amount_minor: 117700, tendered_minor: 117700, change_minor: 0, reference: null }], refunds: [], khata: null,
  tax_invoice: { number: null, qr: null, status: "not_registered" }, feedback_whatsapp: null,
} as unknown as Receipt;

const sendTo = async (number: string) => {
  render(<ReceiptDialog receipt={receipt} onClose={() => {}} />);
  fireEvent.change(screen.getByPlaceholderText("+92…"), { target: { value: number } });
  fireEvent.click(screen.getByRole("button", { name: "Send" }));
  await waitFor(() => expect(vi.mocked(api)).toHaveBeenCalled());
};

beforeEach(() => { vi.mocked(api).mockReset(); vi.mocked(toast.success).mockReset(); vi.mocked(toast.error).mockReset(); });
afterEach(cleanup);

// 29 Dec 2026 review: with no WhatsApp phone linked the receipt is only stored, and the till said "Receipt sent".
describe("ReceiptDialog, Send by WhatsApp", () => {
  it("says the receipt was sent when a phone will carry it", async () => {
    vi.mocked(api).mockResolvedValue({ sent: true, status: "queued", to: "+923001234567" });
    await sendTo("03001234567");
    expect(vi.mocked(api)).toHaveBeenCalledWith("/orders/o1/receipt/send", { method: "POST", auth: "pos", body: { phone: "03001234567" } });
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Receipt sent to +923001234567"));
    expect(toast.error).not.toHaveBeenCalled();
  });

  it("says it was not sent, and who can fix it, when WhatsApp is not connected", async () => {
    vi.mocked(api).mockResolvedValue({ sent: false, status: "logged", to: "+923001234567" });
    await sendTo("03001234567");
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Receipt not sent", "WhatsApp is not connected for this business. The owner connects it in the admin panel: Settings, WhatsApp."));
    expect(toast.success).not.toHaveBeenCalled();
  });
});
