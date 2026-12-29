require "rails_helper"

# 29 Dec 2026 review (reports-server-1, screens-money-7): Order Taker Reports summed order totals and never took
# refunds off, so its Total Sales stood above the Sales and Cashier reports for the same days; its Daily Report tab
# counted open, unpaid orders as revenue and kept a refunded order's payment in the CASH column, so the columns did
# not add up to the revenue beside them; and its Discount Rate card, labelled "Discounts as a share of gross sales",
# held the share of orders that carried a discount. Every figure now follows the one revenue rule (Reports::Revenue;
# docs/FLOWS.md 12.3: revenue counts completed orders only, open orders are shown separately).
RSpec.describe "Order Taker Reports follow the one revenue rule", type: :request do
  let!(:owner) { signup_business }
  let(:biz) { owner.business }
  let!(:m) { build_menu!(biz) }
  let(:day) { today_for(biz) }
  let(:range) { "from=#{day}&to=#{day}" }

  def headers = auth_headers(owner) # a fresh token each time: one example sells on the day before

  before { within(biz) { PaymentMethod.seed_defaults!(biz) unless PaymentMethod.exists? } }

  def order!(lines, extra = {})
    api_post "/api/v1/orders", { order_type: "walk_in", lines: lines, place: true }.merge(extra), headers: headers
    expect(response).to have_http_status(:created), response.body
    json
  end

  def pay!(order, method = "cash")
    api_post "/api/v1/orders/#{order[:id]}/payments", { payments: [ { method_code: method, amount_minor: order[:total_minor] } ] }, headers: headers
    expect(response).to have_http_status(:created), response.body
    order
  end

  def refund!(order, amount)
    api_post "/api/v1/orders/#{order[:id]}/refunds", { amount_minor: amount, method_code: "cash", reason: "Cold" }, headers: headers
    expect(response).to have_http_status(:created), response.body
  end

  def burger = { product_id: m[:burger].id }
  def chai = { product_id: m[:chai].id }

  def report(name, query = range)
    get "/api/v1/reports/#{name}?#{query}", headers: headers
    expect(response).to have_http_status(:ok), response.body
    json
  end

  # One waiter's day: a burger paid and Rs 100 of it refunded, a chai paid and refunded in full, a burger paid, and a
  # burger still open.
  def trading_day!
    a = pay!(order!([ burger ]))
    refund!(a, 10_000)
    b = pay!(order!([ chai ]))
    refund!(b, b[:total_minor])
    pay!(order!([ burger ]))
    order!([ burger ])
  end

  it "shows the same Total Sales as the Sales and Cashier reports on a day with refunds" do
    trading_day!
    expect(report("overview")).to include(orders: 3, revenue_minor: 94_400)
    expect(report("arfapos/cashiers")[:cards]).to include(orders: 3, sales_minor: 94_400)

    r = report("arfapos/order_takers")
    expect(r[:cards]).to include(orders: 3, sales_minor: 94_400, avg_order_minor: 31_466)
    expect(r[:rows].size).to eq(1)
    expect(r[:rows].first).to include(completed: 3, pending: 1, sales_minor: 94_400, avg_order_minor: 31_466)
    # The older endpoint behind the same page's Day by day table says the same.
    expect(report("order_takers")[:data].first).to include(orders: 3, revenue_minor: 94_400)
  end

  it "keeps to the one rule under the category filter" do
    trading_day!
    drinks = within(biz) { m[:chai].category_id }
    r = report("arfapos/order_takers", "#{range}&category=#{drinks}")
    # Only the chai order holds a drink: sold on the day and refunded in full on the day.
    expect(r[:cards]).to include(orders: 1, sales_minor: 0)
  end

  it "takes a refund's share of the service charge off, as the Sales overview does" do
    within(biz) { biz.update!(settings: biz.settings.merge("service_charge_percent" => 10)) }
    o = pay!(order!([ burger ], order_type: "dine_in"))
    expect(o[:service_charge_minor]).to eq(4_500)
    pay!(order!([ burger ], order_type: "dine_in"))
    refund!(o, o[:total_minor])
    expect(report("overview")[:service_charge_minor]).to eq(4_500)
    r = report("arfapos/order_takers")
    expect(r[:cards][:service_charge_minor]).to eq(4_500)
    expect(r[:rows].first[:service_charge_minor]).to eq(4_500)
  end

  describe "Daily Report tab" do
    def daily
      get "/api/v1/reports/arfapos/order_taker_daily?day=#{day}", headers: headers
      expect(response).to have_http_status(:ok), response.body
      json
    end

    it "counts sold orders only, shows open orders in their own column, and its columns add up to the revenue" do
      trading_day!
      d = daily
      expect(d[:cards]).to include(orders: 3, revenue_minor: 94_400, open_orders: 1, open_minor: 52_200, staff_active: 1)
      row = d[:rows].first
      expect(row).to include(orders: 3, revenue_minor: 94_400, account_minor: 0, open_orders: 1, open_minor: 52_200)
      # Cash: 522 + 92.80 + 522 taken, less the 100 and the 92.80 given back.
      expect(row[:methods]).to eq(cash: 94_400)
      expect(row[:methods].values.sum + row[:account_minor]).to eq(row[:revenue_minor])
      expect(d[:method_codes]).to eq(%w[cash])
      # The same figure as the page's Day by day table for that day.
      expect(report("order_takers/daily")[:data].first).to include(orders: 3, revenue_minor: 94_400)
    end

    it "puts a sale on a customer's account under khata and an order completed unpaid under Account" do
      within(biz) { Setting.write!(biz, { "pos.order_behavior.direct_unpaid_orders" => true }) }
      api_post "/api/v1/customers", { name: "Ali Raza", phone: "+923001112233" }, headers: headers
      expect(response).to have_http_status(:created), response.body
      pay!(order!([ burger ], customer_id: json[:id]), "khata")
      pay!(order!([ chai ]))
      unpaid = order!([ burger ])
      api_post "/api/v1/orders/#{unpaid[:id]}/complete", {}, headers: headers
      expect(response).to have_http_status(:ok), response.body

      row = daily[:rows].first
      expect(row).to include(orders: 3, revenue_minor: 113_680, account_minor: 52_200, open_orders: 0, open_minor: 0)
      expect(row[:methods]).to eq(cash: 9_280, khata: 52_200)
      expect(row[:methods].values.sum + row[:account_minor]).to eq(row[:revenue_minor])
    end

    it "shows a reopened order that was lowered at what it keeps: the excess handed back is no cash sale" do
      o = pay!(order!([ burger.merge(quantity: 3) ])) # Rs 1,566 paid
      api_post "/api/v1/orders/#{o[:id]}/reopen", {}, headers: headers
      expect(response).to have_http_status(:ok), response.body
      api_patch "/api/v1/orders/#{o[:id]}", { lines: [ { id: json[:items].first[:id], product_id: m[:burger].id, quantity: 2 } ] }, headers: headers
      expect(response).to have_http_status(:ok), response.body
      refund!(o, 52_200) # the third burger's money, given back while the order was open
      api_post "/api/v1/orders/#{o[:id]}/complete", {}, headers: headers
      expect(response).to have_http_status(:ok), response.body

      row = daily[:rows].first
      expect(row).to include(orders: 1, revenue_minor: 104_400, methods: { cash: 104_400 }, account_minor: 0, open_orders: 0)
      expect(report("overview")).to include(orders: 1, revenue_minor: 104_400)
    end

    it "takes yesterday's sale back on the day its money went back, and leaves yesterday's sheet as it was" do
      a = nil
      travel_to(1.day.ago) { a = pay!(order!([ burger ])) }
      refund!(a, 10_000)
      pay!(order!([ chai ]))

      row = daily[:rows].first
      expect(row).to include(orders: 1, revenue_minor: 9_280 - 10_000)
      expect(row[:methods]).to eq(cash: 9_280 - 10_000)

      get "/api/v1/reports/arfapos/order_taker_daily?day=#{day - 1}", headers: headers
      expect(json[:rows].first).to include(orders: 1, revenue_minor: 52_200, methods: { cash: 52_200 }, account_minor: 0)
    end
  end

  # 29 Dec 2026 check: an order nobody at the till took (a guest's QR order from the table, an order from the online
  # storefront: no waiter and no puncher) was dropped from the main tab, so its Total Sales stood below the Sales
  # report and below its own Daily Report tab, which listed the same order. Such orders now stand in a row of their
  # own. The guest order is made here by clearing the taker of a till order, the state a guest order is saved in.
  describe "orders with no order taker" do
    let(:label) { "No order taker (online and QR)" }

    def guest!(order)
      within(biz) { Order.where(id: order[:id]).update_all(taken_by_membership_id: nil, waiter_membership_id: nil) }
      order
    end

    it "counts them in the totals and lists them in a row of their own, as the Daily Report tab and the Sales report do" do
      within(biz) { biz.update!(settings: biz.settings.merge("service_charge_percent" => 10)) }
      a = guest!(pay!(order!([ burger ], order_type: "dine_in"))) # Rs 567 with the service charge, no taker
      refund!(a, 10_000)
      pay!(order!([ chai ]))    # Rs 92.80, punched by the owner
      guest!(order!([ burger ])) # a guest's order still open
      sales = 56_700 - 10_000 + 9_280

      expect(report("overview")).to include(orders: 2, revenue_minor: sales)
      expect(report("grand_spec")).to include(orders: 2, sales_minor: sales)

      r = report("arfapos/order_takers")
      expect(r[:cards]).to include(sales_minor: sales, orders: 2, avg_order_minor: sales / 2, no_service_charge: 1)
      expect(r[:cards][:service_charge_minor]).to eq(report("overview")[:service_charge_minor])
      expect(r[:rows].map { |x| [ x[:name], x[:membership_id], x[:completed], x[:pending], x[:sales_minor] ] })
        .to eq([ [ label, nil, 1, 1, 46_700 ], [ owner.user.name, owner.id, 1, 0, 9_280 ] ])
      expect(r[:rows].sum { |x| x[:sales_minor] }).to eq(r[:cards][:sales_minor])
      # The row is no member of staff: it is not counted as an order taker.
      expect(r[:cards]).to include(order_takers: 1, active: 1)

      get "/api/v1/reports/arfapos/order_taker_daily?day=#{day}", headers: headers
      expect(json[:cards]).to include(orders: 2, revenue_minor: sales, open_orders: 1)
      expect(json[:rows].map { |x| [ x[:name], x[:revenue_minor] ] }).to eq([ [ label, 46_700 ], [ owner.user.name, 9_280 ] ])
    end

    it "keeps them under the category filter" do
      guest!(pay!(order!([ chai ])))
      pay!(order!([ burger ]))
      drinks = within(biz) { m[:chai].category_id }
      r = report("arfapos/order_takers", "#{range}&category=#{drinks}")
      expect(r[:cards]).to include(orders: 1, sales_minor: 9_280)
      expect(r[:rows].map { |x| x[:name] }).to eq([ label ])
    end
  end

  it "shows Discount Rate as the discounts' share of gross sales, as the card says" do
    a = order!([ burger.merge(quantity: 2) ]) # Rs 900 before tax
    api_post "/api/v1/orders/#{a[:id]}/discounts", { kind: "fixed", value: 50, reason: "Regular guest" }, headers: headers
    expect(response).to have_http_status(:ok), response.body
    pay!(json)
    pay!(order!([ burger.merge(quantity: 2) ]))

    r = report("arfapos/order_takers")
    expect(r[:cards]).to include(orders: 2, discount_minor: 5_000, discount_rate_percent: 2.8) # Rs 50 of Rs 1,800
    # Per order taker both readings stay: the share of orders with a discount, and the discounts' share of gross sales.
    expect(r[:rows].first).to include(discounted_orders: 1, discount_percent: 50.0, gross_minor: 180_000, impact_percent: 2.8)
  end
end
