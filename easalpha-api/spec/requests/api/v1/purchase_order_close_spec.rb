require "rails_helper"

# 29 Dec 2026 review (purchasing-server-8): a partly received purchase order could never be ended. Cancel said "close
# it" and no close existed, so what the supplier would never send counted as on order in Demand for good. And a line
# that received more than was ordered counted as a negative quantity on order.
RSpec.describe "Closing a partly received purchase order", type: :request do
  let!(:owner) { signup_business }
  let(:biz) { owner.business }
  let(:headers) { auth_headers(owner) }
  let(:branch) { within(biz) { Branch.first } }

  def seed!
    within(biz) do
      Unit.seed_defaults!
      PaymentMethod.seed_defaults!(biz) unless PaymentMethod.exists?
      StockSection.default_for(branch)
      g, kg, pcs = %w[g kg pcs].map { |c| Unit.find_by!(code: c) }
      { kg: kg, chicken: StockItem.create!(name: "Chicken", sku: "CHK", base_unit: g, purchase_unit: kg, minimum_qty: 5_000), buns: StockItem.create!(name: "Bun", sku: "BUN", base_unit: pcs) }
    end
  end

  def supplier!
    api_post "/api/v1/suppliers", { name: "Metro" }, headers: headers
    json[:id]
  end

  def order!(supplier, lines, send: true)
    api_post "/api/v1/purchase_orders", { supplier_id: supplier, lines: lines, send: send }, headers: headers
    expect(response).to have_http_status(:created), response.body
    json
  end

  def receive!(po, line, quantity)
    api_post "/api/v1/purchase_orders/#{po[:id]}/receive", { lines: [ { purchase_order_line_id: line[:id], quantity: quantity, unit_cost_minor: line[:unit_cost_minor] } ] }, headers: headers
    expect(response).to have_http_status(:created), response.body
    json
  end

  def demand(sku)
    get "/api/v1/stock/demand", headers: headers
    json[:rows].find { |r| r[:item][:sku] == sku }
  end

  it "ends the order as it stands: what came is kept and owed, the rest is no longer on order" do
    s = seed!
    sup = supplier!
    po = order!(sup, [ { stock_item_id: s[:chicken].id, unit_id: s[:kg].id, quantity: 10, unit_cost_minor: 52_000 } ])
    expect(receive!(po, po[:lines].first, 2)[:purchase_order][:status]).to eq("partial")
    expect(demand("CHK")).to include(on_hand: "2000.0", on_order: "8000.0", buy_qty: "0.0")

    api_post "/api/v1/purchase_orders/#{po[:id]}/cancel", { reason: "The supplier will not send the rest" }, headers: headers
    expect(response).to have_http_status(:conflict)
    expect(json[:error][:code]).to eq("purchase_order.partial")
    expect(json[:error][:message]).to include("close")

    api_post "/api/v1/purchase_orders/#{po[:id]}/close", { reason: "The supplier will not send the rest" }, headers: headers
    expect(response).to have_http_status(:ok), response.body
    expect(json).to include(status: "received", total_minor: 520_000, payable_minor: 104_000, due_minor: 104_000)
    expect(json[:received_at]).to be_present
    expect(json[:lines].first).to include(quantity: "10.0", received_base_qty: "2000.0", outstanding_base_qty: "8000.0")
    expect(demand("CHK")).to include(on_hand: "2000.0", on_order: "0.0", buy_qty: "8000.0")
    get "/api/v1/purchasing/summary", headers: headers
    expect(json).to include(open_purchase_orders: 0, open_purchase_orders_minor: 0, payables_minor: 104_000)
    log = within(biz) { AuditLog.where(action: "po_close").last }
    expect(log.after).to include("reason" => "The supplier will not send the rest")

    # Nothing more is received on it, and it is closed once.
    api_post "/api/v1/purchase_orders/#{po[:id]}/receive", {}, headers: headers
    expect(response).to have_http_status(:conflict)
    api_post "/api/v1/purchase_orders/#{po[:id]}/close", {}, headers: headers
    expect(response).to have_http_status(:conflict)
    expect(json[:error][:code]).to eq("purchase_order.status")
  end

  it "closes only a partly received order, and needs the right to edit orders" do
    s = seed!
    sup = supplier!
    line = [ { stock_item_id: s[:buns].id, quantity: 10, unit_cost_minor: 2_000 } ]
    draft = order!(sup, line, send: false)
    sent = order!(sup, line)
    [ draft, sent ].each do |po|
      api_post "/api/v1/purchase_orders/#{po[:id]}/close", {}, headers: headers
      expect(response).to have_http_status(:conflict), response.body
      expect(json[:error][:code]).to eq("purchase_order.status")
    end
    partial = order!(sup, line)
    receive!(partial, partial[:lines].first, 4)
    viewer = add_member!(biz, "cashier")
    within(biz) { viewer.set_permissions!(%w[PURCHASE_ORDERS PO_RECEIVE]) }
    api_post "/api/v1/purchase_orders/#{partial[:id]}/close", {}, headers: auth_headers(viewer.reload)
    expect(response).to have_http_status(:forbidden)
    expect(within(biz) { PurchaseOrder.find(partial[:id]).status }).to eq("partial")
  end

  it "opens again when a receipt of the closed order is cancelled, so the goods can be received again" do
    s = seed!
    sup = supplier!
    po = order!(sup, [ { stock_item_id: s[:buns].id, quantity: 10, unit_cost_minor: 2_000 } ])
    grn = receive!(po, po[:lines].first, 4)[:receipt]
    api_post "/api/v1/purchase_orders/#{po[:id]}/close", {}, headers: headers
    expect(json[:status]).to eq("received")
    api_post "/api/v1/goods_receipts/#{grn[:id]}/cancel", { reason: "Wrong invoice" }, headers: headers
    expect(response).to have_http_status(:ok), response.body
    get "/api/v1/purchase_orders/#{po[:id]}", headers: headers
    expect(json).to include(status: "sent", received_at: nil)
  end

  it "does not count a line that received more than was ordered as a negative quantity on order" do
    s = seed!
    sup = supplier!
    po = order!(sup, [ { stock_item_id: s[:chicken].id, unit_id: s[:kg].id, quantity: 2, unit_cost_minor: 52_000 }, { stock_item_id: s[:buns].id, quantity: 10, unit_cost_minor: 2_000 } ])
    line = po[:lines].find { |l| l[:item_name] == "Chicken" }
    expect(receive!(po, line, 4)[:purchase_order][:status]).to eq("partial")
    # 4,000 g on hand against a target of 10,000 g (twice the minimum): 6,000 g to buy, nothing on order.
    expect(demand("CHK")).to include(on_hand: "4000.0", on_order: "0.0", buy_qty: "6000.0")
  end
end
