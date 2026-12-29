require "rails_helper"

# 29 Dec 2026 review (reports-server-2, screens-money-4, recipes-costing-server-5): on the Financial report the Daily
# Profit/Loss Trend took each day's profit as sales including tax less expenses (no tax, no cost of goods, no waste),
# the Net Profit margin was a share of sales including tax, and the Orders COGS Breakdown took profit from the order
# total including tax, summed sale rows that had since been reversed and left packaging out. All of them contradicted
# the profit and loss on the same page. Business Overview showed a gross profit that still held the tax beside a
# margin that did not.
RSpec.describe "Financial report: every profit figure agrees with its profit and loss", type: :request do
  let!(:owner) { signup_business }
  let(:biz) { owner.business }
  let(:headers) { auth_headers(owner) }
  let(:branch) { within(biz) { Branch.first } }
  let!(:m) { build_menu!(biz) } # burger Rs 450 and chai Rs 80, 16% tax added on
  let(:day) { today_for(biz) }

  before do
    within(biz) do
      PaymentMethod.seed_defaults!(biz) unless PaymentMethod.exists?
      Unit.seed_defaults!
      ExpenseCategory.seed_defaults!
    end
  end

  def ok!
    raise "#{request.method} #{request.path} -> #{response.status} #{response.body[0, 300]}" unless [ 200, 201 ].include?(response.status)
    json
  end

  # A stock item in the Kitchen, received at a cost.
  def item!(name, cost_minor, packaging: false)
    pcs = within(biz) { Unit.find_by!(code: "pcs") }
    api_post "/api/v1/stock_items", { name: name, base_unit_id: pcs.id, is_packaging: packaging }, headers: headers
    item = ok!
    api_post "/api/v1/stock_documents", { kind: "receive", to_section_id: kitchen.id, post: true, lines: [ { stock_item_id: item[:id], quantity: 100, unit_cost_minor: cost_minor } ] }, headers: headers
    ok!
    item
  end

  def kitchen = within(biz) { StockSection.default_for(branch) }

  def sell!(lines, type: "walk_in")
    api_post "/api/v1/orders", { order_type: type, lines: lines, place: true }, headers: headers
    o = ok!
    api_post "/api/v1/orders/#{o[:id]}/payments", { payments: [ { method_code: "cash", amount_minor: o[:total_minor] } ] }, headers: headers
    ok!
    o
  end

  def financial(from = day, to = day)
    get "/api/v1/reports/arfapos/financial?from=#{from}&to=#{to}", headers: headers
    ok!
  end

  it "takes tax, cost of goods, waste and expenses off each day's profit, so the trend adds up to Net Profit" do
    bun = item!("Bun", 20_000)
    api_post "/api/v1/recipes", { product_id: m[:burger].id, name: "Burger", lines: [ { stock_item_id: bun[:id], quantity: 1 } ] }, headers: headers
    ok!
    2.times { sell!([ { product_id: m[:burger].id } ]) } # Rs 450 + Rs 72 tax each, one Rs 200 bun each
    utilities = within(biz) { ExpenseCategory.find_by!(name: "Utilities") }
    api_post "/api/v1/expenses", { category_id: utilities.id, amount_minor: 5_000, method_code: "cash", paid_to: "K-Electric" }, headers: headers
    ok!
    api_post "/api/v1/stock_documents", { kind: "waste", from_section_id: kitchen.id, reason: "Dropped", post: true, lines: [ { stock_item_id: bun[:id], quantity: 1 } ] }, headers: headers
    ok!

    f = financial(day - 2, day)
    # Gross profit is net sales less cost of goods, as the books' Profit and Loss on the same page has it (30 Dec
    # 2026: this page took the waste off it too, so the page held two gross profits); waste is an operating cost.
    expect(f[:pnl]).to include(sales_minor: 104_400, tax_minor: 14_400, net_minor: 90_000, cogs_minor: 40_000, gross_profit_minor: 50_000, expenses_minor: 5_000, waste_minor: 20_000,
                               stock_differences_minor: 0, other_minor: 0, operating_minor: 25_000, net_profit_minor: 25_000)
    today = f[:daily].find { |r| r[:date] == day.iso8601 }
    expect(today).to include(revenue_minor: 104_400, income_minor: 90_000, cost_minor: 60_000, expenses_minor: 5_000, profit_minor: 25_000)
    expect(f[:daily].sum { |r| r[:profit_minor] }).to eq(f[:pnl][:net_profit_minor])
    expect(f[:daily].first).to include(revenue_minor: 0, profit_minor: 0) # a day with no trade
    # Both margins are a share of revenue before tax.
    expect(f[:pnl][:gross_margin_percent]).to eq(55.6)
    expect(f[:cards]).to include(net_profit_minor: 25_000, net_margin_percent: 27.8)
    # The books' own statement on the same page says the same.
    get "/api/v1/finance/profit_loss?from=#{day}&to=#{day}", headers: headers
    expect(ok!).to include(gross_profit_minor: 50_000, gross_margin_percent: 55.6, net_profit_minor: 25_000, net_margin_percent: 27.8)

    # Each order: profit and margin on its revenue before tax.
    expect(f[:orders_cogs].size).to eq(2)
    expect(f[:orders_cogs]).to all(include(revenue_minor: 52_200, net_minor: 45_000, cogs_minor: 20_000, profit_minor: 25_000, margin_percent: 55.6))

    # Business Overview: the gross profit beside the margin is the same income less the same cost.
    get "/api/v1/reports/business_overview", headers: headers
    expect(ok![:today]).to include(revenue_minor: 104_400, gross_margin_percent: 55.6, gross_profit_minor: 50_000)
  end

  # 30 Dec 2026, the client's report: "P&L and financial reports are not properly aligned". The Financial page left
  # the stock count differences and every other entry in the books out of its net profit, so a day with a stock
  # adjustment or a cash payout showed one net profit in its cards and another in the Profit and Loss under them.
  it "shows the books' net profit, line for line, on a day with a stock adjustment and a journal voucher" do
    bun = item!("Bun", 20_000)
    api_post "/api/v1/recipes", { product_id: m[:burger].id, name: "Burger", lines: [ { stock_item_id: bun[:id], quantity: 1 } ] }, headers: headers
    ok!
    sell!([ { product_id: m[:burger].id } ])
    # Three buns lost in a stock adjustment (Rs 600), and Rs 30 of bank charges booked by a journal voucher.
    api_post "/api/v1/stock_documents", { kind: "adjustment", from_section_id: kitchen.id, reason: "Recount", post: true, lines: [ { stock_item_id: bun[:id], quantity: -3 } ] }, headers: headers
    ok!
    api_post "/api/v1/finance/journal", { description: "Bank charges", lines: [ { code: "5190", debit_minor: 3_000 }, { code: "1010", credit_minor: 3_000 } ] }, headers: headers
    ok!

    get "/api/v1/finance/profit_loss?from=#{day}&to=#{day}", headers: headers
    books = ok!
    f = financial
    expect(books[:operating][:stock_differences_minor]).to be_positive
    expect(books[:operating][:other_minor]).to eq(3_000)
    expect(f[:pnl]).to include(net_minor: books[:revenue][:net_sales_minor], cogs_minor: books[:cost_of_goods_minor], gross_profit_minor: books[:gross_profit_minor],
                               gross_margin_percent: books[:gross_margin_percent], expenses_minor: books[:operating][:expenses_minor], waste_minor: books[:operating][:waste_minor],
                               stock_differences_minor: books[:operating][:stock_differences_minor], other_minor: books[:operating][:other_minor],
                               operating_minor: books[:operating][:total_minor], net_profit_minor: books[:net_profit_minor])
    expect(f[:cards]).to include(net_profit_minor: books[:net_profit_minor], net_margin_percent: books[:net_margin_percent], cogs_minor: books[:cost_of_goods_minor])
    expect(f[:pnl][:gross_profit_minor] - f[:pnl][:operating_minor]).to eq(f[:pnl][:net_profit_minor])
    expect(f[:daily].sum { |r| r[:profit_minor] }).to eq(books[:net_profit_minor])
  end

  it "counts an order's stock once after it was reopened and lowered, as its Cost Analysis and the P&L do" do
    within(biz) { m[:burger].update!(tax_rate: nil); m[:tax].update!(is_default: false) } # Rs 450, no tax
    bun = item!("Bun", 10_000)
    api_post "/api/v1/recipes", { product_id: m[:burger].id, name: "Burger", lines: [ { stock_item_id: bun[:id], quantity: 1 } ] }, headers: headers
    ok!
    o = sell!([ { product_id: m[:burger].id, quantity: 3 } ])
    api_post "/api/v1/orders/#{o[:id]}/reopen", {}, headers: headers
    line = ok![:items].first
    api_patch "/api/v1/orders/#{o[:id]}", { lines: [ { id: line[:id], product_id: m[:burger].id, quantity: 2 } ] }, headers: headers
    ok!
    api_post "/api/v1/orders/#{o[:id]}/refunds", { amount_minor: 45_000, method_code: "cash", reason: "One less" }, headers: headers
    ok!
    api_post "/api/v1/orders/#{o[:id]}/complete", {}, headers: headers
    ok!
    # The ledger: three buns out (since reversed), three back, two out.
    expect(within(biz) { StockLedgerEntry.where(ref_table: "orders", ref_id: o[:id]).order(:created_at).pluck(:kind, :value_minor) }).to eq([ [ "sale", -30_000 ], [ "sale_return", 30_000 ], [ "sale", -20_000 ] ])

    f = financial
    expect(f[:pnl][:cogs_minor]).to eq(20_000)
    expect(f[:orders_cogs]).to eq([ f[:orders_cogs].first ])
    expect(f[:orders_cogs].first).to include(revenue_minor: 90_000, net_minor: 90_000, kitchen_minor: 20_000, cogs_minor: 20_000, profit_minor: 70_000, margin_percent: 77.8)
    get "/api/v1/orders/#{o[:id]}/cost_analysis", headers: headers
    expect(ok!).to include(revenue_minor: 90_000, cogs_minor: 20_000, profit_minor: 70_000)
  end

  it "counts the box a takeaway line takes, as the P&L does" do
    within(biz) { m[:burger].update!(tax_rate: nil); m[:tax].update!(is_default: false) }
    bun = item!("Bun", 10_000)
    box = item!("Box", 1_500, packaging: true)
    api_post "/api/v1/recipes", { product_id: m[:burger].id, name: "Burger", lines: [ { stock_item_id: bun[:id], quantity: 1 } ] }, headers: headers
    ok!
    pcs = within(biz) { Unit.find_by!(code: "pcs") }
    api_put "/api/v1/products/#{m[:burger].id}/consumables", { rows: [ { order_type: "takeaway", stock_item_id: box[:id], quantity: 1, unit_id: pcs.id } ] }, headers: headers
    ok!
    o = sell!([ { product_id: m[:burger].id } ], type: "takeaway")

    f = financial
    expect(f[:pnl][:cogs_minor]).to eq(11_500)
    expect(f[:orders_cogs].first).to include(order_id: o[:id], cogs_minor: 11_500, profit_minor: 45_000 - 11_500)
  end

  it "shows a refunded order at what it keeps, not at a full sale with no cost" do
    bun = item!("Bun", 20_000)
    api_post "/api/v1/recipes", { product_id: m[:burger].id, name: "Burger", lines: [ { stock_item_id: bun[:id], quantity: 1 } ] }, headers: headers
    ok!
    full = sell!([ { product_id: m[:burger].id } ])
    part = sell!([ { product_id: m[:burger].id } ])
    api_post "/api/v1/orders/#{full[:id]}/refunds", { amount_minor: full[:total_minor], method_code: "cash", reason: "Wrong order" }, headers: headers
    ok!
    api_post "/api/v1/orders/#{part[:id]}/refunds", { amount_minor: 11_600, method_code: "cash", reason: "Cold" }, headers: headers # Rs 100 and its Rs 16 tax
    ok!

    f = financial
    rows = f[:orders_cogs].index_by { |r| r[:order_id] }
    cogs_full = rows[full[:id]][:cogs_minor] # 0 when the refund put the bun back, Rs 200 when it was recorded as waste
    expect(rows[full[:id]]).to include(revenue_minor: 0, net_minor: 0, profit_minor: -cogs_full, margin_percent: nil)
    expect(rows[part[:id]]).to include(revenue_minor: 40_600, net_minor: 35_000, cogs_minor: 20_000, profit_minor: 15_000, margin_percent: 42.9)
    # The rows' revenue before tax adds up to the P&L's.
    expect(rows.values.sum { |r| r[:net_minor] }).to eq(f[:pnl][:net_minor])
  end
end
