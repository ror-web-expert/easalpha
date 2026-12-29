require "rails_helper"

# 29 Dec 2026 review (stock-server-7): with "Deduct stock on sale" off (its hint reads "Off: nothing is deducted on
# sale"), a completed order keeps an empty stamp and a "skipped" audit row. The safety net took every completed order
# of the last 14 days with an empty stamp, so the first run after the switch came on deducted all of those past sales
# from the stock the owner had just counted in, with cost-of-goods vouchers to match. An order whose last check was
# skipped because the switch was off is not a lost deduction: the net leaves it alone, and Retry on Deduction Health
# still deducts one such order on purpose.
RSpec.describe "Stock::SafetyNet and orders sold while deduct on sale was off", type: :request do
  let!(:owner) { signup_business }
  let(:biz) { owner.business }
  let(:headers) { auth_headers(owner) }
  let(:branch) { within(biz) { Branch.first } }
  let!(:m) { build_menu!(biz, with_tax: false) }
  let!(:set) do
    within(biz) do
      PaymentMethod.seed_defaults!(biz) unless PaymentMethod.exists?
      Unit.seed_defaults!
      { kitchen: StockSection.default_for(branch), bun: StockItem.create!(name: "Bun", base_unit: Unit.find_by!(code: "pcs")) }
    end
  end

  before do
    api_post "/api/v1/recipes", { product_id: m[:burger].id, name: "Burger", lines: [ { stock_item_id: set[:bun].id, quantity: 1 } ] }, headers: headers
    expect(response).to have_http_status(:created), response.body
  end

  def switch!(on)
    api_patch "/api/v1/inventory_settings", { deduct_stock_on_sale: on }, headers: headers
    expect(response).to have_http_status(:ok), response.body
  end

  def paid!(quantity)
    api_post "/api/v1/orders", { order_type: "walk_in", lines: [ { product_id: m[:burger].id, quantity: quantity } ], place: true }, headers: headers
    expect(response).to have_http_status(:created), response.body
    o = json
    api_post "/api/v1/orders/#{o[:id]}/payments", { payments: [ { method_code: "cash", amount_minor: o[:total_minor], tendered_minor: o[:total_minor] } ] }, headers: headers
    expect(response).to have_http_status(:created), response.body
    o
  end

  def opening!(quantity)
    api_post "/api/v1/stock_documents", { kind: "opening_balance", to_section_id: set[:kitchen].id, post: true, lines: [ { stock_item_id: set[:bun].id, quantity: quantity, unit_cost_minor: 1_000 } ] }, headers: headers
    expect(response).to have_http_status(:created), response.body
  end

  def buns = within(biz) { StockLevel.where(stock_item_id: set[:bun].id).sum(:quantity).to_i }
  def cost_of_goods = within(biz) { JournalLine.joins(:gl_account).where(gl_accounts: { code: "5000" }).sum("debit_minor - credit_minor").to_i }
  def last_run = within(biz) { SafetyNetRun.order(:ran_at).last }

  it "does not deduct the sales made while the switch was off once it is turned on" do
    switch!(false)
    orders = 3.times.map { paid!(2) }
    within(biz) do
      expect(Order.where(id: orders.map { |o| o[:id] }).pluck(:stock_deducted_at)).to eq([ nil, nil, nil ])
      expect(DeductionAudit.where(order_id: orders.map { |o| o[:id] }).pluck(:status)).to eq(%w[skipped skipped skipped])
    end
    opening!(50)
    switch!(true)

    get "/api/v1/stock/deduction_health", headers: headers
    expect(response).to have_http_status(:ok), response.body
    expect(json[:buckets]).to include(pending: 0, never_ran: 0, skipped: 3)
    expect(json[:problem_orders]).to eq([])

    # The job as the worker runs it: the app role, no business set.
    as_app_role { StockSafetyNetJob.perform_now }
    expect(last_run).to have_attributes(trigger: "job", checked: 0, deducted: 0)
    expect(buns).to eq(50)
    expect(cost_of_goods).to eq(0)

    # A sale made now deducts as always.
    paid!(1)
    expect(buns).to eq(49)

    # Retry on Deduction Health still deducts one of the old orders, on purpose.
    api_post "/api/v1/stock/deduction_health/#{orders.first[:id]}/retry", {}, headers: headers
    expect(response).to have_http_status(:ok), response.body
    expect(buns).to eq(47)
  end

  it "still catches a deduction that was lost while the switch was on" do
    opening!(50)
    o = paid!(2)
    expect(buns).to eq(48)
    # The call at completion never came: no stamp, and the rows it would have written are not there.
    lost = paid!(3)
    within(biz) do
      Order.find(lost[:id]).update_columns(stock_deducted_at: nil)
      OrderItem.where(order_id: lost[:id]).update_all(stock_quantity: nil)
      DeductionAudit.where(order_id: lost[:id]).delete_all
    end
    expect(within(biz) { Stock::SafetyNet.candidates.pluck(:id) }).to eq([ lost[:id] ])
    as_app_role { StockSafetyNetJob.perform_now }
    # The rows of the first check are still there, so nothing is taken twice: the stamp is back and the net is clear.
    expect(last_run).to have_attributes(checked: 1)
    expect(within(biz) { [ Order.find(lost[:id]).stock_deducted_at.present?, Stock::SafetyNet.candidates.count, Order.find(o[:id]).stock_deducted_at.present? ] }).to eq([ true, 0, true ])
    expect(buns).to eq(45)
  end

  it "takes an order back once a later check of it fails: skipped then, an error now" do
    switch!(false)
    o = paid!(2)
    opening!(50)
    switch!(true)
    expect(within(biz) { Stock::SafetyNet.candidates.count }).to eq(0)
    # Retried on purpose, and the retry fails half way: that is a lost deduction, and the net finishes it.
    allow(Stock::Ledger).to receive(:apply!).and_raise(StandardError, "database away")
    api_post "/api/v1/stock/deduction_health/#{o[:id]}/retry", {}, headers: headers
    allow(Stock::Ledger).to receive(:apply!).and_call_original
    within(biz) do
      expect(DeductionAudit.where(order_id: o[:id]).order(:checked_at).pluck(:status)).to eq(%w[skipped error])
      expect(Stock::SafetyNet.candidates.pluck(:id)).to eq([ o[:id] ])
      Stock::SafetyNet.sweep!
    end
    expect(buns).to eq(48)
  end
end
