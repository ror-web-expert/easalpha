require "rails_helper"

# ARFAPOS Reports > Business Overview: today's figures against yesterday, the week and month comparisons, the health
# score and the four lists, all by business day.
RSpec.describe "Business overview report", type: :request do
  let!(:owner) { signup_business }
  let(:biz) { owner.business }
  let(:headers) { auth_headers(owner) }
  let(:m) { build_menu!(biz) }

  it "totals today, compares with yesterday and lists what is pending" do
    api_post "/api/v1/orders", { order_type: "walk_in", lines: [ { product_id: m[:chai].id, quantity: 2 } ], place: true }, headers: headers
    paid = json
    api_post "/api/v1/orders/#{paid[:id]}/payments", { payments: [ { method_code: "cash", amount_minor: paid[:total_minor], tendered_minor: paid[:total_minor] } ] }, headers: headers
    api_post "/api/v1/orders", { order_type: "walk_in", lines: [ { product_id: m[:burger].id } ], place: true }, headers: headers
    open = json
    within(biz) do
      Unit.seed_defaults!
      StockItem.create!(name: "Lemons", sku: "LEM", base_unit: Unit.find_by!(code: "pcs"), minimum_qty: 10)
    end
    get "/api/v1/reports/business_overview", headers: headers
    expect(response).to have_http_status(:ok)
    t = json[:today]
    expect(t).to include(revenue_minor: paid[:total_minor], orders: 1, average_order_minor: paid[:total_minor], completed: 1, pending: 1, cancelled: 0)
    expect(t[:gross_margin_percent]).to be_nil
    expect(json[:yesterday]).to eq(revenue_minor: 0, orders: 0)
    expect(json[:change_vs_yesterday_percent]).to be_nil
    expect(json[:week][:this_minor]).to eq(paid[:total_minor])
    expect(json[:month][:this_minor]).to eq(paid[:total_minor])
    expect(json[:health]).to include(revenue_growth: false, gross_margin: false, low_stock: false, order_volume: true, positive: 1, of: 4)
    expect(json[:top_products].first[:name]).to eq("Chai")
    expect(json[:recent_orders].map { |o| o[:id] }).to contain_exactly(paid[:id], open[:id])
    expect(json[:low_stock].map { |i| i[:name] }).to eq([ "Lemons" ])
    expect(json[:pending_payments].map { |o| o[:id] }).to eq([ open[:id] ])
  end

  it "needs a reports permission" do
    cashier = add_member!(biz, "cashier", pin: "1111")
    get "/api/v1/reports/business_overview", headers: auth_headers(cashier)
    expect(response).to have_http_status(:forbidden)
  end
end
