require "rails_helper"

# The ARFAPOS report catalogue (docs/FLOWS.md): every report answers for a period, by business
# day, and the totals agree with the orders placed.
RSpec.describe "ARFAPOS reports", type: :request do
  let!(:owner) { signup_business }
  let(:biz) { owner.business }
  let(:headers) { auth_headers(owner) }
  let(:m) { build_menu!(biz) }
  let(:day) { today_for(biz) }

  def place!(product, qty = 1, extra = {})
    api_post "/api/v1/orders", { order_type: "walk_in", lines: [ { product_id: product.id, quantity: qty } ], place: true }.merge(extra), headers: headers
    json
  end

  def pay!(o)
    api_post "/api/v1/orders/#{o[:id]}/payments", { payments: [ { method_code: "cash", amount_minor: o[:total_minor], tendered_minor: o[:total_minor] } ] }, headers: headers
    expect(response.status).to be_between(200, 201)
    o
  end

  it "answers every report with the period's totals" do
    within(biz) do
      Unit.seed_defaults!
      pcs = Unit.find_by!(code: "pcs")
      tea_bag = StockItem.create!(name: "Tea bag", sku: "TEA", base_unit: pcs)
      Recipe.create!(product: m[:chai], name: "Chai").lines.create!(stock_item: tea_bag, unit: pcs, quantity: 1)
    end
    a = pay!(place!(m[:chai], 2))
    b = pay!(place!(m[:burger]))
    open = place!(m[:chai])
    voided = place!(m[:burger])
    api_post "/api/v1/orders/#{voided[:id]}/void", { reason: "Wrong table" }, headers: headers
    api_post "/api/v1/voucher_batches", { name: "Social", kind: "public", public_code: "EID50", value_kind: "percent", value: 50, usage_limit: 1 }, headers: headers
    v = place!(m[:burger])
    api_post "/api/v1/orders/#{v[:id]}/discounts", { voucher_code: "EID50" }, headers: headers
    expect(response).to have_http_status(:ok)
    v = pay!(json)
    api_post "/api/v1/orders/#{place!(m[:burger])[:id]}/discounts", { voucher_code: "EID50" }, headers: headers
    expect(json[:error][:code]).to eq("voucher.exhausted")
    revenue = a[:total_minor] + b[:total_minor] + v[:total_minor]
    range = "from=#{day}&to=#{day}"

    get "/api/v1/reports/arfapos/sales?#{range}", headers: headers
    expect(response).to have_http_status(:ok)
    expect(json[:cards]).to include(revenue_minor: revenue, orders: 3)
    expect(json[:top].first[:name]).to be_present

    get "/api/v1/reports/arfapos/grand_detail?#{range}", headers: headers
    expect(json[:order_breakdown][:counted_in_sales]).to eq(count: 3, amount_minor: revenue)
    expect(json[:order_breakdown][:still_open][:count]).to eq(2)
    expect(json[:order_breakdown][:cancelled][:count]).to eq(1)
    expect(json[:daily].first[:methods][:cash]).to eq(revenue)

    get "/api/v1/reports/arfapos/calendar_extras?month=#{day.strftime('%Y-%m')}", headers: headers
    expect(json[:open_by_day][day.iso8601.to_sym]).to eq(2)

    get "/api/v1/reports/arfapos/calendar_day?day=#{day.iso8601}", headers: headers
    expect(json[:cards][:total_sales_minor]).to eq(revenue)
    expect(json[:sales][:cash_minor]).to eq(revenue)
    expect(json[:sales][:open_orders]).to eq(2)
    expect(json[:methods].map { |m| m[:method] }).to include("cash")

    get "/api/v1/reports/arfapos/financial?#{range}", headers: headers
    expect(json[:cards][:sales_minor]).to eq(revenue)
    expect(json[:pnl][:net_profit_minor]).to eq(json[:pnl][:gross_profit_minor] - json[:pnl][:expenses_minor])
    expect(json[:orders_cogs].size).to eq(3)

    get "/api/v1/reports/arfapos/products?#{range}", headers: headers
    expect(json[:cards][:product_revenue_minor]).to eq(revenue)
    expect(json[:products].sum { |r| r[:percent] }.round).to eq(100)
    expect(json[:products].find { |r| r[:name] == m[:chai].name }[:inventory]).to include(hash_including(item: "Tea bag", used: 2.0))

    get "/api/v1/reports/arfapos/categories?#{range}", headers: headers
    expect(json[:cards][:revenue_minor]).to eq(revenue)

    get "/api/v1/reports/arfapos/order_takers?#{range}", headers: headers
    expect(json[:cards]).to include(sales_minor: revenue, orders: 3)
    expect(json[:rows].first).to include(completed: 3, pending: 2, cancelled: 1)

    get "/api/v1/reports/arfapos/cashiers?#{range}", headers: headers
    expect(json[:cards][:sales_minor]).to eq(revenue)
    expect(json[:rows].first[:rank]).to eq(1)
    expect(json[:sessions_by_day]).to be_an(Array) # one row per day of the range, never the bare counts hash
    expect(json[:sessions_by_day]).to all(include(:date, :sessions))

    get "/api/v1/reports/arfapos/cashier_till_extras?#{range}", headers: headers
    expect(json[:still_unpaid_orders]).to eq(2)

    get "/api/v1/reports/arfapos/customer_ledger", headers: headers
    expect(json[:cards][:unpaid_orders]).to eq(0) # the two open orders have no customer account, so the ledger does not list them

    get "/api/v1/reports/arfapos/operations?#{range}", headers: headers
    expect(json[:cards][:cancelled]).to eq(1)
    expect(json[:by_status].find { |r| r[:status] == "completed" }[:orders]).to eq(3)

    get "/api/v1/reports/arfapos/order_changes?#{range}", headers: headers
    expect(json[:cards][:cancelled]).to eq(1)
    expect(json[:events].map { |e| e[:event] }).to include("cancelled", "completed")
    expect(json[:reasons].first).to eq(reason: "Wrong table", count: 1)

    get "/api/v1/reports/arfapos/riders?#{range}", headers: headers
    expect(json[:cards][:deliveries]).to eq(0)

    get "/api/v1/reports/arfapos/vouchers?#{range}", headers: headers
    expect(json[:cards][:redemptions]).to eq(1)
    expect(json[:attempts]).to include(redeemed: 1, failed: 1)
    expect(json[:attempts][:reasons].first[:reason]).to eq("voucher.exhausted")
    expect(json[:batches].first).to include(batch: "Social", used: 1)
    expect(json[:ledger].first[:code]).to start_with("EID50")

    get "/api/v1/reports/arfapos/loyalty?#{range}", headers: headers
    expect(json[:cards][:orders]).to eq(3)

    get "/api/v1/reports/arfapos/regular_discounts?#{range}", headers: headers
    expect(json[:cards][:rewards]).to eq(0)

    get "/api/v1/reports/arfapos/order_taker_daily?day=#{day}", headers: headers
    # The three sold orders; the two still open stand in a column of their own, not in the revenue (docs/FLOWS.md 12.3;
    # 29 Dec 2026 review, reports-server-1: they were counted as orders and revenue here).
    expect(json[:cards]).to include(orders: 3, revenue_minor: revenue, open_orders: 2)
    expect(json[:rows].sum { |r| r[:orders] }).to eq(3)
    expect(json[:rows].sum { |r| r[:methods].values.sum }).to eq(revenue)
    expect(json[:method_codes]).to include("cash")

    get "/api/v1/reports/arfapos/products?#{range}", headers: headers
    expect(json[:products].first).to include(:cogs_minor, :profit_minor, :margin_percent)

    get "/api/v1/reports/arfapos/customer_ledger", headers: headers
    expect(json[:unpaid].first).to include(:phone, :days_overdue) if json[:unpaid].any?

    get "/api/v1/reports/arfapos/nope?#{range}", headers: headers
    expect(response).to have_http_status(:not_found)
  end
end
