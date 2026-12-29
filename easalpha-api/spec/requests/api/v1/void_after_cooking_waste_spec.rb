require "rails_helper"

# Review of 29 Dec 2026 (recipes-costing-server-3, stock-server-3). docs/FLOWS.md 2.10 and 6.6: an order voided after
# it was cooked (ready or served) is recorded as waste and listed in Waste & Adjustments. The void row said "waste",
# but stock is taken only when an order is completed, and the void acted only on an order that had been: the food
# that was cooked and thrown away never left stock and no waste was recorded.
RSpec.describe "Voiding an order after it was cooked", type: :request do
  let!(:owner) { signup_business }
  let(:biz) { owner.business }
  let(:branch) { within(biz) { Branch.first } }
  let!(:m) { build_menu!(biz) }
  let(:headers) { auth_headers(owner) }
  let(:day) { today_for(biz) }
  let!(:bun) do
    within(biz) do
      PaymentMethod.seed_defaults!(biz) unless PaymentMethod.exists?
      Unit.seed_defaults!
      kitchen = StockSection.default_for(branch)
      item = StockItem.create!(name: "Bun", base_unit: Unit.find_by!(code: "pcs"))
      Stock::Posting.post!(Stock::Posting.create!({ kind: "receive", to_section_id: kitchen.id }, lines: [ { stock_item_id: item.id, quantity: 100, unit_cost_minor: 200 } ], actor: owner, branch: branch), actor: owner, posting_date: day - 5)
      item
    end
  end

  before do
    api_post "/api/v1/recipes", { product_id: m[:burger].id, name: "Burger", lines: [ { stock_item_id: bun.id, quantity: 1 } ] }, headers: headers
    expect(response).to have_http_status(:created), response.body
  end

  def burgers!(quantity)
    api_post "/api/v1/orders", { order_type: "dine_in", lines: [ { product_id: m[:burger].id, quantity: quantity }, { product_id: m[:chai].id, quantity: 1 } ], place: true }, headers: headers
    expect(response).to have_http_status(:created), response.body
    json
  end

  def void!(order)
    api_post "/api/v1/orders/#{order[:id]}/void", { reason: "Customer walked out" }, headers: headers
    expect(response).to have_http_status(:ok), response.body
    json
  end

  def level = within(biz) { StockLevel.where(stock_item_id: bun.id).sum(:quantity).to_i }
  def rows(order) = within(biz) { StockLedgerEntry.where(ref_table: "orders", ref_id: order[:id]).pluck(:kind, :quantity, :value_minor).map { |k, q, v| [ k, q.to_i, v ] } }

  it "takes the cooked food out of stock as waste and lists it in Waste & Adjustments" do
    o = burgers!(3)
    api_post "/api/v1/orders/#{o[:id]}/serve", {}, headers: headers
    expect(response).to have_http_status(:ok), response.body
    void!(o)
    within(biz) { expect(Void.find_by(order_id: o[:id]).stock_action).to eq("waste") }
    expect(level).to eq(97)
    expect(rows(o)).to eq([ [ "waste", -3, -600 ] ])
    within(biz) do
      audit = DeductionAudit.where(order_id: o[:id]).order(:checked_at).last
      expect(audit.status).to eq("waste")
      expect(audit.ledger_entry_ids.size).to eq(1)
      expect(audit.detail["missing"]).to eq([ "Chai" ]) # no recipe: nothing to take
    end

    get "/api/v1/inventory_reports/waste", params: { from: day.to_s, to: day.to_s }, headers: headers
    expect(response).to have_http_status(:ok), response.body
    expect(json[:cards]).to include(waste_value_minor: 600, entries: 1)
    expect(json[:by_reason].map { |r| r[:key] }).to eq([ "Void after cooking: Customer walked out" ])
    expect(json[:by_item].map { |r| [ r[:key], r[:quantity].to_i ] }).to eq([ [ "Bun", -3 ] ])

    # The books carry it as waste, once.
    within(biz) do
      lines = JournalLine.joins(:journal_entry, :gl_account).where(journal_entries: { ref_id: o[:id] }).pluck("gl_accounts.code", :debit_minor, :credit_minor)
      expect(lines).to contain_exactly([ "5200", 600, 0 ], [ "1200", 0, 600 ])
    end
  end

  it "moves no stock for an order voided before it was cooked (control)" do
    o = burgers!(3)
    void!(o)
    within(biz) { expect(Void.find_by(order_id: o[:id]).stock_action).to eq("returned") }
    expect(level).to eq(100)
    expect(rows(o)).to eq([])
  end

  it "moves no stock while taking stock on sales is switched off" do
    within(biz) { InventorySetting.current.update!(deduct_stock_on_sale: false) }
    o = burgers!(3)
    api_post "/api/v1/orders/#{o[:id]}/serve", {}, headers: headers
    void!(o)
    expect(level).to eq(100)
    expect(rows(o)).to eq([])
  end
end
