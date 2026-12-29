require "rails_helper"

# 29 Dec 2026 review (recipes-analysis-screens-2, recipes-analysis-screens-4, recipes-costing-server-1,
# reports-server-2): the Product & Deal report worked out each product's cost of goods, profit and "stock used" from
# the product's shared recipe row as it stands today: a size with its own recipe showed "No recipe", an archived
# recipe still supplied a cost, a recipe that makes a batch had its whole batch multiplied by the plates sold, the
# waste allowance was left out, and profit was taken from revenue that still held the sales tax. The report now
# reads the stock the sold lines really took (their live ledger rows), so it agrees with the order's Cost Analysis
# and the profit and loss. AI Pricing picked recipes the same wrong way and is covered at the end.
RSpec.describe "Product & Deal report: stock used and cost of goods come from what the sales took", type: :request do
  let!(:owner) { signup_business }
  let(:biz) { owner.business }
  let(:headers) { auth_headers(owner) }
  let(:branch) { within(biz) { Branch.first } }
  let(:day) { today_for(biz) }
  let!(:s) do
    within(biz) do
      Unit.seed_defaults!
      PaymentMethod.seed_defaults!(biz) unless PaymentMethod.exists?
      menu = Menu.create!(name: "Main", is_default: true)
      { kitchen: StockSection.default_for(branch), cat: Category.create!(menu: menu, name: "Mains") }.merge(%w[g kg pcs].to_h { |c| [ c.to_sym, Unit.find_by!(code: c) ] })
    end
  end

  def ok!
    raise "#{request.method} #{request.path} -> #{response.status} #{response.body[0, 300]}" unless [ 200, 201, 204 ].include?(response.status)
    response.body.present? ? json : nil
  end

  def product!(name, price, extra = {})
    api_post "/api/v1/products", { category_id: s[:cat].id, name: name, base_price_minor: price }.merge(extra), headers: headers
    ok!
  end

  # A stock item received into the Kitchen: `cost` is for one purchase unit (a kg, or a piece).
  def item!(name, cost, unit: :pcs, purchase: nil, packaging: false)
    api_post "/api/v1/stock_items", { name: name, base_unit_id: s[unit].id, purchase_unit_id: purchase && s[purchase].id, is_packaging: packaging }.compact, headers: headers
    item = ok!
    api_post "/api/v1/stock_documents", { kind: "receive", to_section_id: s[:kitchen].id, post: true, lines: [ { stock_item_id: item[:id], unit_id: s[purchase || unit].id, quantity: 100, unit_cost_minor: cost } ] }, headers: headers
    ok!
    item
  end

  def recipe!(body)
    api_post "/api/v1/recipes", body, headers: headers
    ok!
  end

  def sell!(lines, type: "takeaway")
    api_post "/api/v1/orders", { order_type: type, lines: lines, place: true }, headers: headers
    o = ok!
    api_post "/api/v1/orders/#{o[:id]}/payments", { payments: [ { method_code: "cash", amount_minor: o[:total_minor] } ] }, headers: headers
    ok!
    o
  end

  def report
    get "/api/v1/reports/arfapos/products?from=#{day}&to=#{day}", headers: headers
    ok!
  end

  def row(name) = (report[:products] + json[:deals]).find { |r| r[:name] == name }

  it "divides a batch recipe by its servings and counts the waste allowance" do
    biryani = product!("Biryani", 95_000)
    chicken = item!("Chicken", 72_000, unit: :g, purchase: :kg)
    rice = item!("Rice", 40_000, unit: :g, purchase: :kg)
    # One pot gives 12 plates: 3 kg chicken, and 2.5 kg rice with a 10% waste allowance.
    recipe!({ product_id: biryani[:id], name: "Biryani pot", yield_qty: 12,
              lines: [ { stock_item_id: chicken[:id], unit_id: s[:kg].id, quantity: 3 }, { stock_item_id: rice[:id], unit_id: s[:kg].id, quantity: 2.5, waste_percent: 10 } ] })
    3.times { sell!([ { product_id: biryani[:id], quantity: 10 } ]) }
    # What the 30 plates took from stock.
    taken = within(biz) { StockLedgerEntry.where(kind: "sale").joins(:stock_item).group("stock_items.name").sum(:quantity) }
    expect(taken.transform_values { |q| -q.to_f.round(3) }).to eq("Chicken" => 7_500.0, "Rice" => 6_875.0)

    r = row("Biryani")
    expect(r[:inventory]).to contain_exactly({ item: "Chicken", per_unit: 250.0, unit: "g", used: 7_500.0 }, { item: "Rice", per_unit: 229.167, unit: "g", used: 6_875.0 })
    # 7.5 kg at Rs 720 and 6.875 kg at Rs 400, as the three sales' ledger rows hold it (each rounded to a paisa).
    cogs = within(biz) { -StockLedgerEntry.where(kind: "sale").sum(:value_minor) }
    expect(cogs).to be_within(2).of(815_000)
    expect(r).to include(quantity: 30.0, revenue_minor: 2_850_000, net_minor: 2_850_000, cogs_minor: cogs, profit_minor: 2_850_000 - cogs, margin_percent: 71.4)
  end

  it "costs a size by its own recipe and leaves a product whose recipe was archived without a cost" do
    chicken = item!("Chicken", 72_000, unit: :g, purchase: :kg)
    pizza = product!("Pizza", 80_000, variants: [ { name: "Small", price_minor: 80_000 }, { name: "Large", price_minor: 150_000 } ])
    small, large = pizza[:variants]
    recipe!({ product_id: pizza[:id], variant_id: small[:id], name: "Pizza Small", lines: [ { stock_item_id: chicken[:id], unit_id: s[:g].id, quantity: 100 } ] })
    recipe!({ product_id: pizza[:id], variant_id: large[:id], name: "Pizza Large", lines: [ { stock_item_id: chicken[:id], unit_id: s[:g].id, quantity: 250 } ] })
    karahi = product!("Karahi", 120_000)
    old = recipe!({ product_id: karahi[:id], name: "Karahi", lines: [ { stock_item_id: chicken[:id], unit_id: s[:g].id, quantity: 500 } ] })
    delete "/api/v1/recipes/#{old[:id]}", headers: headers
    ok!
    sell!([ { product_id: pizza[:id], variant_id: large[:id], quantity: 2 } ])
    sell!([ { product_id: karahi[:id], quantity: 4 } ])
    expect(within(biz) { -StockLedgerEntry.where(kind: "sale").sum(:quantity) }).to eq(500) # the two pizzas only

    expect(row("Pizza (Large)")).to include(cogs_minor: 36_000, profit_minor: 264_000, margin_percent: 88.0, inventory: [ { item: "Chicken", per_unit: 250.0, unit: "g", used: 500.0 } ])
    expect(row("Karahi")).to include(revenue_minor: 480_000, cogs_minor: nil, profit_minor: nil, margin_percent: nil, inventory: [])
  end

  it "takes profit and margin from the price before tax, and the stock from the size's recipe" do
    api_post "/api/v1/tax_rates", { name: "PRA 16%", rate: 16, inclusive: false, authority: "pra", is_default: true }, headers: headers
    tax = ok!
    burger = product!("Burger", 50_000, tax_rate_id: tax[:id], variants: [ { name: "Double", price_minor: 80_000 } ])
    double = burger[:variants].first
    bun = item!("Bun", 10_000)
    recipe!({ product_id: burger[:id], name: "Burger", lines: [ { stock_item_id: bun[:id], quantity: 1 } ] })
    recipe!({ product_id: burger[:id], variant_id: double[:id], name: "Burger double", lines: [ { stock_item_id: bun[:id], quantity: 2 } ] })
    o = sell!([ { product_id: burger[:id], variant_id: double[:id], quantity: 1 } ])
    expect(o).to include(subtotal_minor: 80_000, tax_minor: 12_800, total_minor: 92_800)

    # Revenue stays the line's total with the tax added on (the line reports' rule); profit is on Rs 800.
    expect(row("Burger (Double)")).to include(revenue_minor: 92_800, net_minor: 80_000, cogs_minor: 20_000, profit_minor: 60_000, margin_percent: 75.0,
                                             inventory: [ { item: "Bun", per_unit: 2.0, unit: "pcs", used: 2.0 } ])
    # The order's own Cost Analysis says the same.
    get "/api/v1/orders/#{o[:id]}/cost_analysis", headers: headers
    expect(ok!).to include(revenue_minor: 80_000, cogs_minor: 20_000, profit_minor: 60_000)
  end

  it "counts the box a takeaway line takes and what the parts of a deal took" do
    burger = product!("Burger", 50_000)
    chai = product!("Chai", 8_000)
    bun = item!("Bun", 10_000)
    tea = item!("Tea bag", 500)
    box = item!("Box", 1_500, packaging: true)
    recipe!({ product_id: burger[:id], name: "Burger", lines: [ { stock_item_id: bun[:id], quantity: 1 } ] })
    recipe!({ product_id: chai[:id], name: "Chai", lines: [ { stock_item_id: tea[:id], quantity: 1 } ] })
    api_put "/api/v1/products/#{burger[:id]}/consumables", { rows: [ { order_type: "takeaway", stock_item_id: box[:id], quantity: 1, unit_id: s[:pcs].id } ] }, headers: headers
    ok!
    deal = within(biz) do
      d = Deal.create!(name: "Lunch Box", price_minor: 55_000)
      d.deal_items.create!(product_id: burger[:id], quantity: 1)
      d.deal_items.create!(product_id: chai[:id], quantity: 2)
      d
    end
    sell!([ { product_id: burger[:id], quantity: 2 } ])
    sell!([ { deal_id: deal.id, quantity: 1 } ], type: "walk_in")

    expect(row("Burger")).to include(cogs_minor: 23_000, profit_minor: 77_000, margin_percent: 77.0)
    expect(json[:products].find { |r| r[:name] == "Burger" }[:inventory]).to contain_exactly({ item: "Bun", per_unit: 1.0, unit: "pcs", used: 2.0 }, { item: "Box", per_unit: 1.0, unit: "pcs", used: 2.0 })
    lunch = json[:deals].find { |r| r[:name] == "Lunch Box" }
    expect(lunch).to include(kind: "deal", cogs_minor: 11_000, profit_minor: 44_000, margin_percent: 80.0)
    expect(lunch[:inventory]).to contain_exactly({ item: "Bun", per_unit: 1.0, unit: "pcs", used: 1.0 }, { item: "Tea bag", per_unit: 2.0, unit: "pcs", used: 2.0 })
    # The products' and deals' cost of goods add up to the profit and loss's.
    get "/api/v1/reports/arfapos/financial?from=#{day}&to=#{day}", headers: headers
    expect(ok![:pnl][:cogs_minor]).to eq(23_000 + 11_000)
  end

  it "estimates from the recipe, by the same rule as a sale, while stock is not deducted on sale" do
    api_patch "/api/v1/inventory_settings", { deduct_stock_on_sale: false }, headers: headers
    ok!
    biryani = product!("Biryani", 40_000)
    rice = item!("Rice", 30_000, unit: :g, purchase: :kg)
    recipe!({ product_id: biryani[:id], name: "Biryani", yield_qty: 10, lines: [ { stock_item_id: rice[:id], unit_id: s[:kg].id, quantity: 2, waste_percent: 10 } ] })
    karahi = product!("Karahi", 120_000)
    old = recipe!({ product_id: karahi[:id], name: "Karahi", lines: [ { stock_item_id: rice[:id], unit_id: s[:g].id, quantity: 500 } ] })
    delete "/api/v1/recipes/#{old[:id]}", headers: headers
    ok!
    sell!([ { product_id: biryani[:id], quantity: 3 }, { product_id: karahi[:id], quantity: 1 } ])
    expect(within(biz) { StockLedgerEntry.where(kind: "sale").count }).to eq(0)

    # A serving is a tenth of the pot with its waste: 220 g of rice at Rs 300 a kg, Rs 66.
    expect(row("Biryani")).to include(cogs_minor: 19_800, profit_minor: 100_200, inventory: [ { item: "Rice", per_unit: 220.0, unit: "g", used: 660.0 } ])
    expect(row("Karahi")).to include(cogs_minor: nil, inventory: [])
  end

  # 29 Dec 2026 check: the estimate was added for every line of an order whose stock stamp is empty, also for lines
  # that hold their stock rows. A stock check that fails on a later run clears the stamp and leaves the rows of the
  # first run standing (Stock::Deduction.deduct!), so until the safety net came round such a sale was counted twice.
  it "does not add the recipe estimate to a line that holds its stock rows, when the order's stamp was cleared" do
    burger = product!("Burger", 50_000)
    chai = product!("Chai", 8_000)
    bun = item!("Bun", 10_000)
    tea = item!("Tea bag", 500)
    recipe!({ product_id: burger[:id], name: "Burger", lines: [ { stock_item_id: bun[:id], quantity: 1 } ] })
    o = sell!([ { product_id: burger[:id], quantity: 2 }, { product_id: chai[:id], quantity: 1 } ]) # the chai has no recipe yet
    expect(row("Burger")).to include(cogs_minor: 20_000, inventory: [ { item: "Bun", per_unit: 1.0, unit: "pcs", used: 2.0 } ])
    expect(row("Chai")).to include(cogs_minor: nil, inventory: [])

    # The chai gets its recipe, and a later run of the stock check fails: the stamp is cleared, the buns stay taken.
    recipe!({ product_id: chai[:id], name: "Chai", lines: [ { stock_item_id: tea[:id], quantity: 1 } ] })
    within(biz) { Order.where(id: o[:id]).update_all(stock_deducted_at: nil) }

    expect(row("Burger")).to include(cogs_minor: 20_000, profit_minor: 80_000, inventory: [ { item: "Bun", per_unit: 1.0, unit: "pcs", used: 2.0 } ])
    # The line that holds no rows is still estimated, as any line the stock check has not reached.
    expect(row("Chai")).to include(cogs_minor: 500, inventory: [ { item: "Tea bag", per_unit: 1.0, unit: "pcs", used: 1.0 } ])
    get "/api/v1/reports/arfapos/financial?from=#{day}&to=#{day}", headers: headers
    expect(ok![:pnl][:cogs_minor]).to eq(20_000)
  end

  # Same check, a note: with Deduct stock on sale off a product got the estimate and a deal beside it none.
  it "estimates a deal from the recipes of its parts while stock is not deducted on sale" do
    api_patch "/api/v1/inventory_settings", { deduct_stock_on_sale: false }, headers: headers
    ok!
    burger = product!("Burger", 50_000)
    chai = product!("Chai", 8_000)
    fries = product!("Fries", 20_000) # no recipe
    bun = item!("Bun", 10_000)
    tea = item!("Tea bag", 500)
    recipe!({ product_id: burger[:id], name: "Burger", lines: [ { stock_item_id: bun[:id], quantity: 1 } ] })
    recipe!({ product_id: chai[:id], name: "Chai", lines: [ { stock_item_id: tea[:id], quantity: 1 } ] })
    deal, plain = within(biz) do
      d = Deal.create!(name: "Lunch Box", price_minor: 55_000)
      d.deal_items.create!(product_id: burger[:id], quantity: 1)
      d.deal_items.create!(product_id: chai[:id], quantity: 2)
      d.deal_items.create!(product_id: fries[:id], quantity: 1)
      e = Deal.create!(name: "Fries Twice", price_minor: 30_000)
      e.deal_items.create!(product_id: fries[:id], quantity: 2)
      [ d, e ]
    end
    sell!([ { deal_id: deal.id, quantity: 3 }, { product_id: burger[:id], quantity: 1 } ], type: "walk_in")
    sell!([ { deal_id: plain.id, quantity: 1 } ], type: "walk_in")
    expect(within(biz) { StockLedgerEntry.where(kind: %w[sale packaging]).count }).to eq(0)

    expect(row("Burger")).to include(cogs_minor: 10_000)
    lunch = json[:deals].find { |r| r[:name] == "Lunch Box" }
    # Three boxes: 3 buns at Rs 100 and 6 tea bags at Rs 5; the fries have no recipe and add nothing.
    expect(lunch).to include(kind: "deal", quantity: 3.0, revenue_minor: 165_000, cogs_minor: 33_000, profit_minor: 132_000, margin_percent: 80.0)
    expect(lunch[:inventory]).to contain_exactly({ item: "Bun", per_unit: 1.0, unit: "pcs", used: 3.0 }, { item: "Tea bag", per_unit: 2.0, unit: "pcs", used: 6.0 })
    # A deal none of whose parts has a recipe stays without a cost, as a product with no recipe does.
    expect(json[:deals].find { |r| r[:name] == "Fries Twice" }).to include(cogs_minor: nil, profit_minor: nil, inventory: [])
  end

  describe "AI Pricing" do
    def ai_rows
      get "/api/v1/reports/ai_pricing", params: { refresh: "true" }, headers: headers
      ok![:payload][:rows].index_by { |r| r[:name] }
    end

    it "costs a size by its own recipe at the size's price, and gives an archived recipe no cost" do
      chicken = item!("Chicken", 72_000, unit: :g, purchase: :kg)
      pizza = product!("Pizza", 30_000, variants: [ { name: "Small", price_minor: 30_000 }, { name: "Large", price_minor: 50_000 } ])
      small, large = pizza[:variants]
      recipe!({ product_id: pizza[:id], variant_id: small[:id], name: "Pizza Small", lines: [ { stock_item_id: chicken[:id], unit_id: s[:g].id, quantity: 100 } ] })
      recipe!({ product_id: pizza[:id], variant_id: large[:id], name: "Pizza Large", lines: [ { stock_item_id: chicken[:id], unit_id: s[:g].id, quantity: 500 } ] })
      karahi = product!("Karahi", 120_000)
      old = recipe!({ product_id: karahi[:id], name: "Karahi", lines: [ { stock_item_id: chicken[:id], unit_id: s[:g].id, quantity: 500 } ] })
      delete "/api/v1/recipes/#{old[:id]}", headers: headers
      ok!
      sell!([ { product_id: pizza[:id], variant_id: large[:id], quantity: 2 } ])
      sell!([ { product_id: karahi[:id], quantity: 1 } ])

      rows = ai_rows
      # Large: Rs 500 against 500 g of chicken (Rs 360), a thin 28% margin on a big share of sales.
      expect(rows["Pizza (Large)"]).to include(price_minor: 50_000, cost_minor: 36_000, margin_percent: 28.0, suggestion: "raise_price")
      expect(rows["Karahi"]).to include(cost_minor: nil, margin_percent: nil, suggestion: "review_cost", reason: "No recipe cost; margin unknown")

      # The nightly job builds the same rows as the job worker sees the database: the app role, no business set.
      expect { as_app_role { AiInsightsJob.perform_now } }.to change { within(biz) { AiInsight.where(kind: "pricing").count } }.by(1)
      latest = within(biz) { AiInsight.where(kind: "pricing").order(:generated_at).last }
      expect(latest.payload["rows"].find { |r| r["name"] == "Pizza (Large)" }).to include("price_minor" => 50_000, "cost_minor" => 36_000, "margin_percent" => 28.0)
    end

    it "sets the cost against the price before tax when the price includes the tax" do
      api_post "/api/v1/tax_rates", { name: "GST 16% in price", rate: 16, inclusive: true, authority: "fbr", is_default: true }, headers: headers
      ok!
      burger = product!("Burger", 58_000) # Rs 500 before tax
      bun = item!("Bun", 35_000)
      recipe!({ product_id: burger[:id], name: "Burger", lines: [ { stock_item_id: bun[:id], quantity: 1 } ] })
      sell!([ { product_id: burger[:id], quantity: 1 } ])

      # (500 - 350) / 500, not (580 - 350) / 580 = 39.7%.
      expect(ai_rows["Burger"]).to include(price_minor: 58_000, price_ex_tax_minor: 50_000, cost_minor: 35_000, margin_percent: 30.0, suggestion: "raise_price")
    end
  end
end
