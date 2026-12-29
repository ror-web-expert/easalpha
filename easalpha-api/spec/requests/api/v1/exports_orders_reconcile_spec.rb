require "rails_helper"

# 29 Dec 2026 review: the orders file could not be reconciled. It had no delivery charge, tip, rounding or refund
# column, so a delivery order's total was Rs 150 more than its columns explained and the file's totals were above the
# Sales report by every refund; and its rows came out in id order (random UUIDs), not by day and serial. The payments
# and order items files were shuffled the same way.
RSpec.describe "Orders, payments and order items exports", type: :request do
  let!(:owner) { signup_business }
  let(:biz) { owner.business }
  let!(:m) { build_menu!(biz) }
  let(:day) { today_for(biz) }
  def headers = auth_headers(owner) # a fresh token each time: one example makes orders a day back

  before { within(biz) { PaymentMethod.seed_defaults!(biz) unless PaymentMethod.exists? } }

  def order!(lines, **extra)
    api_post "/api/v1/orders", { order_type: "walk_in", lines: lines, place: true }.merge(extra), headers: headers
    expect(response).to have_http_status(:created), response.body
    json
  end

  def pay!(o, **extra)
    api_post "/api/v1/orders/#{o[:id]}/payments", { payments: [ { method_code: "cash", amount_minor: o[:total_minor] + extra[:tip_minor].to_i } ] }.merge(extra), headers: headers
    expect(response).to have_http_status(:created), response.body
    json[:order]
  end

  def export(kind, from: day, to: day)
    get "/api/v1/exports/#{kind}?from=#{from}&to=#{to}", headers: headers
    expect(response).to have_http_status(:ok), response.body[0, 200]
    CSV.parse(response.body, headers: true)
  end

  def minor(row, column) = (BigDecimal(row[column]) * 100).to_i

  # What a row's columns come to. Tax that is already in the prices is inside the subtotal, so it is not added again.
  def parts(row)
    minor(row, "subtotal") - minor(row, "discount") + minor(row, "service_charge") + minor(row, "tax") - minor(row, "tax_in_prices") + minor(row, "delivery_charge") + minor(row, "tip") + minor(row, "rounding")
  end

  def burger = { product_id: m[:burger].id }
  def chai = { product_id: m[:chai].id }

  it "explains every order's total with its columns: delivery charge, tip and rounding are there" do
    api_post "/api/v1/customers", { name: "Hira", phone: "03005556677", addresses: [ { line1: "House 12", area: "Phase 5 DHA", is_default: true } ] }, headers: headers
    expect(response).to have_http_status(:created), response.body
    delivery = pay!(order!([ burger ], order_type: "delivery", customer_id: json[:id], address_id: json[:addresses].first[:id], delivery_charge_minor: 15_000))
    expect(delivery).to include(subtotal_minor: 50_000, tax_minor: 8_000, delivery_charge_minor: 15_000, total_minor: 73_000)
    tipped = pay!(order!([ chai ]), tip_minor: 2_000)
    expect(tipped).to include(tip_minor: 2_000, total_minor: 11_280)

    rows = export("orders")
    expect(rows.headers).to eq(%w[business_day serial type source status payment_status customer table subtotal discount service_charge tax tax_in_prices delivery_charge tip rounding total paid refunded staff_meal placed_at paid_at voided_reason number])
    # The last column is the order's day number (30 Dec 2026): day-month-year and the day's serial.
    expect(rows.map { |r| r["number"] }).to all(match(/\A\d{6}-\d+\z/))
    row = rows.find { |r| r["type"] == "delivery" }
    expect(row.to_h).to include("subtotal" => "500.0", "tax" => "80.0", "delivery_charge" => "150.0", "tip" => "0.0", "rounding" => "0.0", "total" => "730.0", "refunded" => "0.0")
    expect(rows.find { |r| r["serial"] == tipped[:serial].to_s }.to_h).to include("tip" => "20.0", "total" => "112.8")
    rows.each { |r| expect(parts(r)).to eq(minor(r, "total")), "order #{r['serial']}" }
  end

  it "writes the rounding of a whole-rupee total, so the columns still add up" do
    biz.update_columns(settings: biz.settings.merge("total_rounding" => 1)) # whole rupees
    o = pay!(order!([ chai ])) # Rs 80 + 16% is Rs 92.80, rounded to Rs 93
    expect(o).to include(total_minor: 9_300, rounding_minor: 20)
    expect(export("orders").first.to_h).to include("subtotal" => "80.0", "tax" => "12.8", "rounding" => "0.2", "total" => "93.0")
  end

  it "shows what was refunded on each order, so the file agrees with the Sales report" do
    refunded = pay!(order!([ burger ]))
    api_post "/api/v1/orders/#{refunded[:id]}/refunds", { amount_minor: 10_000, method_code: "cash", reason: "cold" }, headers: headers
    expect(response).to have_http_status(:created), response.body
    pay!(order!([ chai ]))

    rows = export("orders")
    expect(rows.find { |r| r["serial"] == refunded[:serial].to_s }.to_h).to include("total" => "522.0", "paid" => "522.0", "refunded" => "100.0")
    expect(rows.find { |r| r["serial"] != refunded[:serial].to_s }["refunded"]).to eq("0.0")
    get "/api/v1/reports/overview?from=#{day}&to=#{day}", headers: headers
    expect(json).to include(refunds_minor: 10_000)
    expect(rows.sum { |r| minor(r, "total") - minor(r, "refunded") }).to eq(json[:revenue_minor])
  end

  it "writes orders, payments and order items by business day and serial, not in id order" do
    yesterday = day - 1
    travel_to(Time.current - 1.day) { 4.times { pay!(order!([ chai ])) } }
    7.times { pay!(order!([ burger, chai ])) }
    # Ids are random, so their order tells nothing about the serials: this is what the file used to follow.
    expect(within(biz) { Order.order(:id).pluck(:business_day, :serial) }).not_to eq(within(biz) { Order.order(:business_day, :serial).pluck(:business_day, :serial) })
    expected = [ yesterday.to_s ].product(%w[1 2 3 4]) + [ day.to_s ].product(%w[1 2 3 4 5 6 7])

    expect(export("orders", from: yesterday).map { |r| [ r["business_day"], r["serial"] ] }).to eq(expected)
    expect(export("payments", from: yesterday).map { |r| [ r["business_day"], r["serial"] ] }).to eq(expected)
    items = export("order_items", from: yesterday)
    expect(items.map { |r| [ r["business_day"], r["serial"] ] }).to eq([ yesterday.to_s ].product(%w[1 2 3 4]) + [ day.to_s ].product(%w[1 2 3 4 5 6 7]).flat_map { |r| [ r, r ] })
    # Within an order, the lines in the order they were rung up.
    expect(items.select { |r| r["business_day"] == day.to_s }.map { |r| r["item"] }).to eq([ "Zinger Burger", "Chai" ] * 7)
  end

  # These two already asked for an order (.order(:number), .order(:occurred_at)) that find_each dropped.
  it "writes stock documents by number and the stock ledger by time, as their code always asked for" do
    item, section = within(biz) do
      Unit.seed_defaults!
      [ StockItem.create!(name: "Bun", base_unit: Unit.find_by!(code: "pcs")), StockSection.default_for(Branch.first) ]
    end
    8.times do |n|
      api_post "/api/v1/stock_documents", { kind: "receive", to_section_id: section.id, lines: [ { stock_item_id: item.id, quantity: n + 1, unit_cost_minor: 1_000 } ], post: true }, headers: headers
      expect(response).to have_http_status(:created), response.body
    end
    expect(within(biz) { StockDocument.order(:id).pluck(:number) }).not_to eq((1..8).to_a)

    docs = export("stock_documents")
    expect(docs.map { |r| r["number"] }).to eq(within(biz) { StockDocument.order(:number).map(&:label) })
    expect(docs.size).to eq(8)
    ledger = export("stock_ledger")
    expect(ledger.map { |r| BigDecimal(r["quantity"]).to_i }).to eq((1..8).to_a)
    expect(ledger.map { |r| r["occurred_at"] }).to eq(ledger.map { |r| r["occurred_at"] }.sort)
  end

  it "writes supplier payments by the day they were paid on" do
    api_post "/api/v1/suppliers", { name: "Metro" }, headers: headers
    expect(response).to have_http_status(:created), response.body
    supplier = json[:id]
    [ 3, 1, 4, 0, 2, 5 ].each do |ago|
      api_post "/api/v1/suppliers/#{supplier}/payments", { amount_minor: 1_000 * (ago + 1), method_code: "bank", reference: "TT-#{ago}", paid_on: (day - ago).to_s }, headers: headers
      expect(response).to have_http_status(:created), response.body
    end
    rows = export("supplier_payments", from: day - 10)
    expect(rows.map { |r| r["paid_on"] }).to eq((0..5).map { |ago| (day - ago).to_s }.reverse)
    expect(rows.map { |r| r["amount"] }).to eq(%w[60.0 50.0 40.0 30.0 20.0 10.0])
  end

  it "still answers with the header alone for a range with no orders" do
    expect(export("orders", from: day - 60, to: day - 40).size).to eq(0)
    expect(response.body.lines.size).to eq(1)
  end

  # 29 Dec 2026 check: the columns added up only when tax goes on top of the prices. With tax-inclusive prices the tax
  # is already inside the subtotal, and the file had no column that said so: a Rs 450 burger read subtotal 450, tax
  # 62.07, total 450, Rs 62.07 too many. A staff meal reads total 0 whatever its columns say, and nothing marked it.
  describe "tax that is already in the prices, and staff meals" do
    # The burger's price now holds its tax; the chai's tax still goes on top.
    def burger_price_holds_tax!
      within(biz) { m[:burger].update!(tax_rate: TaxRate.create!(name: "PRA 16% in price", rate: 16, inclusive: true, authority: "pra")) }
    end

    def row_of(rows, order) = rows.find { |r| r["serial"] == order[:serial].to_s }.to_h

    it "says how much of the tax is already in the prices, so every row adds up to its total" do
      burger_price_holds_tax!
      held = pay!(order!([ burger ]))
      expect(held).to include(subtotal_minor: 45_000, tax_minor: 6_207, total_minor: 45_000)
      mixed = pay!(order!([ burger, chai ]))
      expect(mixed).to include(subtotal_minor: 53_000, tax_minor: 6_207 + 1_280, total_minor: 45_000 + 9_280)
      on_top = pay!(order!([ chai ]))

      rows = export("orders")
      expect(row_of(rows, held)).to include("subtotal" => "450.0", "tax" => "62.07", "tax_in_prices" => "62.07", "total" => "450.0")
      expect(row_of(rows, mixed)).to include("subtotal" => "530.0", "tax" => "74.87", "tax_in_prices" => "62.07", "total" => "542.8")
      expect(row_of(rows, on_top)).to include("subtotal" => "80.0", "tax" => "12.8", "tax_in_prices" => "0.0", "total" => "92.8")
      expect(rows.size).to eq(3)
      rows.each { |r| expect(parts(r)).to eq(minor(r, "total")), "order #{r['serial']}" }
    end

    it "counts the lines a void cancelled, which its figures still hold, and not a line taken off before it" do
      within(biz) { m[:tax].update!(inclusive: true) } # every price holds its tax
      o = order!([ burger, chai ])
      expect(o).to include(subtotal_minor: 53_000, total_minor: 53_000)
      kept = o[:items].find { |i| i[:name] == "Zinger Burger" }
      api_patch "/api/v1/orders/#{o[:id]}", { lines: [ { id: kept[:id], product_id: m[:burger].id } ] }, headers: headers
      expect(response).to have_http_status(:ok), response.body
      expect(json).to include(subtotal_minor: 45_000, tax_minor: 6_207, total_minor: 45_000)
      api_post "/api/v1/orders/#{o[:id]}/void", { reason: "walked out" }, headers: headers
      expect(response).to have_http_status(:ok), response.body
      expect(within(biz) { OrderItem.where(order_id: o[:id]).order(:sort_order).pluck(:status, :cancelled_reason) }).to eq([ [ "cancelled", "void: walked out" ], %w[cancelled removed] ])

      row = export("orders").first
      expect(row.to_h).to include("status" => "voided", "subtotal" => "450.0", "tax" => "62.07", "tax_in_prices" => "62.07", "total" => "450.0", "voided_reason" => "walked out")
      expect(parts(row)).to eq(minor(row, "total"))
    end

    it "marks a staff meal, whose total is nothing whatever its columns come to" do
      meal = order!([ chai ], is_staff_meal: true, staff_meal_reason: "lunch")
      expect(meal).to include(is_staff_meal: true, subtotal_minor: 8_000, tax_minor: 1_280, total_minor: 0)
      sold = pay!(order!([ chai ]))

      rows = export("orders")
      expect(row_of(rows, meal)).to include("staff_meal" => "true", "subtotal" => "80.0", "tax" => "12.8", "tax_in_prices" => "0.0", "rounding" => "0.0", "total" => "0.0", "paid" => "0.0")
      expect(row_of(rows, sold)).to include("staff_meal" => "false", "total" => "92.8")
      # Every row that is not a staff meal adds up; the staff meal's columns say what the food would have come to.
      rows.reject { |r| r["staff_meal"] == "true" }.each { |r| expect(parts(r)).to eq(minor(r, "total")), "order #{r['serial']}" }
      expect(parts(rows.find { |r| r["staff_meal"] == "true" })).to eq(9_280)
    end
  end
end
