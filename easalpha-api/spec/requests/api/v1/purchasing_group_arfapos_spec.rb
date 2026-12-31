require "rails_helper"

# ARFAPOS Purchasing and Suppliers pages (24 Dec 2026): purchase return cards, the all-supplier ledger and the payment cards.
RSpec.describe "ARFAPOS purchasing and supplier totals", type: :request do
  let!(:owner) { signup_business }
  let(:biz) { owner.business }
  let(:headers) { auth_headers(owner) }

  def setup_stock
    pcs = within(biz) do
      Unit.seed_defaults!
      PaymentMethod.seed_defaults!(biz) unless PaymentMethod.exists?
      Unit.find_by!(code: "pcs")
    end
    within(biz) { StockItem.create!(name: "Bun", sku: "BUN-1", base_unit: pcs) }
  end

  # 02:30 on 1 January in Karachi is still 31 December in UTC: the payment belongs to the branch's day, not the server's.
  describe "a payment after midnight" do
    around { |ex| travel_to(Time.utc(2026, 12, 31, 21, 30)) { ex.run } }

    it "is dated on the branch's business day and counts in this month" do
      setup_stock
      api_post "/api/v1/suppliers", { name: "Metro", opening_balance_minor: 5_000 }, headers: headers
      api_post "/api/v1/suppliers/#{json[:id]}/payments", { amount_minor: 4_000, method_code: "cash" }, headers: headers
      get "/api/v1/supplier_payments", headers: headers
      expect(json[:totals]).to include(paid_minor: 4_000, this_month_minor: 4_000)
      expect(within(biz) { SupplierPayment.pluck(:paid_on, :business_day) }).to eq([ [ Date.new(2027, 1, 1), Date.new(2027, 1, 1) ] ])
    end
  end

  it "sums purchase returns by settlement and finds orders by product or SKU" do
    bun = setup_stock
    api_post "/api/v1/suppliers", { name: "Metro", opening_balance_minor: 5_000 }, headers: headers
    sup = json
    api_post "/api/v1/purchase_orders", { supplier_id: sup[:id], lines: [ { stock_item_id: bun.id, quantity: 10, unit_cost_minor: 1_000 } ], send: true }, headers: headers
    po = json
    api_post "/api/v1/purchase_orders/#{po[:id]}/receive", {}, headers: headers
    expect(response).to have_http_status(:created)
    grn = json[:receipt]
    api_post "/api/v1/purchase_returns", { supplier_id: sup[:id], goods_receipt_id: grn[:id], reason: "Stale", settlement: "credit_note", lines: [ { stock_item_id: bun.id, quantity: 2, unit_cost_minor: 1_000 } ] }, headers: headers
    expect(response).to have_http_status(:created)
    api_post "/api/v1/purchase_returns", { supplier_id: sup[:id], goods_receipt_id: grn[:id], reason: "Broken", settlement: "cash_refund", method_code: "cash", lines: [ { stock_item_id: bun.id, quantity: 1, unit_cost_minor: 1_000 } ] }, headers: headers
    expect(response).to have_http_status(:created)

    get "/api/v1/purchase_returns/summary", headers: headers
    expect(json).to include(total: 2, returned_minor: 3_000, credit_notes: 1, credit_notes_minor: 2_000, cash_refunds: 1, cash_refunds_minor: 1_000)
    get "/api/v1/purchase_returns", params: { settlement: "cash_refund", q: "broken" }, headers: headers
    expect(json[:data].size).to eq(1)

    get "/api/v1/purchase_orders", params: { q: "bun-1" }, headers: headers
    expect(json[:data].map { |r| r[:id] }).to eq([ po[:id] ])
    get "/api/v1/purchase_orders", params: { q: "PO-#{po[:number]}" }, headers: headers
    expect(json[:data].size).to eq(1)
    get "/api/v1/purchase_orders", params: { q: "nothing-here" }, headers: headers
    expect(json[:data]).to be_empty

    # All-supplier ledger: opening 5,000 + purchase 10,000 - credit note 2,000 - cash refund 1,000 (+ refund received back)
    api_post "/api/v1/suppliers/#{sup[:id]}/payments", { amount_minor: 4_000, method_code: "cash" }, headers: headers
    get "/api/v1/supplier_ledger", headers: headers
    expect(json[:tiles]).to include(opening_minor: 5_000, purchases_minor: 10_000, payments_minor: 4_000, returns_minor: 3_000, suppliers: 1)
    expect(json[:entries].map { |e| e[:type] }).to include("Opening", "Purchase", "Return", "Payment")
    expect(json[:entries].first).to include(:supplier_name, :balance_minor)
    get "/api/v1/supplier_ledger", params: { type: "Payment" }, headers: headers
    expect(json[:entries].map { |e| e[:type] }.uniq).to eq([ "Payment" ])
    get "/api/v1/supplier_ledger", params: { from: (Date.current + 2).iso8601, to: (Date.current + 3).iso8601 }, headers: headers
    expect(json[:entries]).to be_empty
    expect(json[:tiles][:purchases_minor]).to eq(0)

    # Payment cards: the unallocated 4,000 is pending settlement; Reversed lists nothing
    get "/api/v1/supplier_payments", headers: headers
    expect(json[:totals]).to include(paid_minor: 4_000, pending_minor: 4_000, pending_count: 1, this_month_minor: 4_000)
    get "/api/v1/supplier_payments", params: { status: "reversed" }, headers: headers
    expect(json[:data]).to be_empty
    get "/api/v1/supplier_payments", params: { q: "metro" }, headers: headers
    expect(json[:data].size).to eq(1)

    get "/api/v1/suppliers/summary", headers: headers
    expect(json).to include(suppliers: 1, active_suppliers: 1, purchases: 1)
  end
end
