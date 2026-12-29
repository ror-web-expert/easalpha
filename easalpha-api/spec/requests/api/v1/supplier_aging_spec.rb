require "rails_helper"

# 29 Dec 2026 review of payables aging (Purchasing, Payables aging and the aging on a supplier's ledger).
#   purchasing-server-7, inventory-screens-6: an advance the supplier was taken on with (a negative opening balance) and
#     money received back from a supplier were left out, so the aging total disagreed with the balance beside it.
#   inventory-screens-6: an "As of" day in the past still counted receipts and payments dated after it.
RSpec.describe "Payables aging", type: :request do
  let!(:owner) { signup_business }
  let(:biz) { owner.business }
  let(:headers) { auth_headers(owner) }
  let(:branch) { within(biz) { Branch.first } }
  let(:today) { today_for(biz) }
  let(:buns) do
    within(biz) do
      Unit.seed_defaults!
      PaymentMethod.seed_defaults!(biz) unless PaymentMethod.exists?
      StockSection.default_for(branch)
      StockItem.create!(name: "Bun", sku: "BUN", base_unit: Unit.find_by!(code: "pcs"))
    end
  end

  def supplier!(name, extra = {})
    api_post "/api/v1/suppliers", { name: name }.merge(extra), headers: headers
    expect(response).to have_http_status(:created), response.body
    json[:id]
  end

  # A receipt of this many rupees, dated on a day.
  def receive!(supplier, rupees, on = nil)
    api_post "/api/v1/goods_receipts", { supplier_id: supplier, received_on: on&.to_s, lines: [ { stock_item_id: buns.id, quantity: rupees, unit_cost_minor: 100 } ] }.compact, headers: headers
    expect(response).to have_http_status(:created), response.body
    json[:id]
  end

  def pay!(supplier, amount, extra = {})
    api_post "/api/v1/suppliers/#{supplier}/payments", { amount_minor: amount, method_code: "cash" }.merge(extra), headers: headers
    expect(response).to have_http_status(:created), response.body
  end

  def ledger(supplier)
    get "/api/v1/suppliers/#{supplier}/ledger", headers: headers
    expect(response).to have_http_status(:ok), response.body
    json
  end

  def report(as_of = nil)
    get "/api/v1/purchasing/aging", params: { as_of: as_of&.to_s }.compact, headers: headers
    expect(response).to have_http_status(:ok), response.body
    json
  end

  def rows_of(answer) = answer[:rows].to_h { |r| [ r[:supplier][:name], r[:aging] ] }
  def buckets(current: 0, d31: 0, d61: 0, over: 0) = { current: current, "31_60": d31, "61_90": d61, over_90: over, total: current + d31 + d61 + over }
  def payables = get("/api/v1/purchasing/summary", headers: headers) && json[:payables_minor]

  it "counts an advance the supplier was taken on with against the oldest receipt, so the total is the balance" do
    api_post "/api/v1/suppliers/import", { csv: "name,opening_balance\nAdvance Co,-500\n" }, headers: headers
    expect(json).to eq({ created: 1, updated: 0 })
    advance = within(biz) { Supplier.find_by!(name: "Advance Co").id }
    receive!(advance, 2_000)
    metro = supplier!("Metro")
    receive!(metro, 1_000)

    l = ledger(advance)
    expect(l[:supplier][:balance_minor]).to eq(150_000)
    expect(l[:tiles]).to include(balance_minor: 150_000, ties_out: true)
    expect(l[:aging]).to eq(buckets(current: 150_000))
    r = report
    expect(rows_of(r)).to eq("Advance Co" => buckets(current: 150_000), "Metro" => buckets(current: 100_000))
    expect(r[:totals][:total]).to eq(250_000)
    expect(payables).to eq(250_000)
    get "/api/v1/suppliers/aging_report", headers: headers
    expect(json[:totals][:total]).to eq(250_000)
  end

  it "counts money received back from a supplier as owed again from the day it came" do
    refunder = supplier!("Refunder")
    receive!(refunder, 2_000, today - 40)
    pay!(refunder, 30_000, direction: "received")
    l = ledger(refunder)
    expect(l[:supplier][:balance_minor]).to eq(230_000)
    expect(l[:aging]).to eq(buckets(current: 30_000, d31: 200_000))

    # Rs 2,100 paid: the receipt of 40 days ago is settled first, then Rs 100 of the money that came back.
    pay!(refunder, 210_000)
    expect(ledger(refunder)[:aging]).to eq(buckets(current: 20_000))
    expect(rows_of(report)).to eq("Refunder" => buckets(current: 20_000))
  end

  it "ages a manual adjustment either way and a credit note, and leaves a cash refund out" do
    metro = supplier!("Metro", opening_balance_minor: 10_000)
    grn = receive!(metro, 1_000, today - 35)
    api_post "/api/v1/suppliers/#{metro}/adjust", { amount_minor: 5_000, reason: "Late fee" }, headers: headers
    api_post "/api/v1/suppliers/#{metro}/adjust", { amount_minor: -2_000, reason: "Discount" }, headers: headers
    api_post "/api/v1/purchase_returns", { supplier_id: metro, goods_receipt_id: grn, reason: "Stale", settlement: "credit_note", lines: [ { stock_item_id: buns.id, quantity: 100 } ] }, headers: headers
    expect(response).to have_http_status(:created), response.body
    api_post "/api/v1/purchase_returns", { supplier_id: metro, goods_receipt_id: grn, reason: "Stale", settlement: "cash_refund", method_code: "cash", lines: [ { stock_item_id: buns.id, quantity: 50 } ] }, headers: headers
    expect(response).to have_http_status(:created), response.body
    # Owed: opening 100 + receipt 1,000 + fee 50, less discount 20 and credit note 100 = Rs 1,030. The Rs 120 of
    # credits settle the receipt of 35 days ago first, the oldest of the three.
    l = ledger(metro)
    expect(l[:supplier][:balance_minor]).to eq(103_000)
    expect(l[:aging]).to eq(buckets(current: 15_000, d31: 88_000))
  end

  describe "as of a day in the past" do
    it "shows what was owed on that day, aged to that day, without what was received or paid since" do
      metro = supplier!("Metro")
      receive!(metro, 1_000, today - 50)
      receive!(metro, 400, today - 5)
      pay!(metro, 40_000)
      late = supplier!("Late Starter")
      receive!(late, 700)
      settled = supplier!("Settled Since")
      receive!(settled, 300, today - 45)
      pay!(settled, 30_000)

      # Today: Rs 400 paid today settles part of the receipt of 50 days ago.
      expect(rows_of(report)).to eq("Late Starter" => buckets(current: 70_000), "Metro" => buckets(current: 40_000, d31: 60_000))
      # Ten days ago: only the first Metro receipt, then 40 days old, and the receipt Settled Since has paid for today.
      r = report(today - 10)
      expect(rows_of(r)).to eq("Metro" => buckets(d31: 100_000), "Settled Since" => buckets(d31: 30_000))
      expect(r[:totals]).to eq(buckets(d31: 130_000))
      expect(r[:suppliers_with_due]).to eq(2)
      # Before anything was received, nothing was owed.
      expect(report(today - 60)[:rows]).to be_empty

      get "/api/v1/suppliers/#{metro}/aging", params: { as_of: (today - 10).to_s }, headers: headers
      expect(json).to eq(buckets(d31: 100_000))
    end

    it "counts a payment on the day it was dated" do
      metro = supplier!("Metro")
      receive!(metro, 1_000, today - 50)
      pay!(metro, 25_000, paid_on: (today - 20).to_s)
      expect(rows_of(report(today - 21))).to eq("Metro" => buckets(current: 100_000))
      expect(rows_of(report(today - 20))).to eq("Metro" => buckets(current: 75_000))
      expect(rows_of(report)).to eq("Metro" => buckets(d31: 75_000))
    end
  end
end
