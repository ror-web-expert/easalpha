require "rails_helper"

# 29 Dec 2026 check of the purchasing fixes: POST /goods_receipts took any purchase order's id and any order line's id.
# Closing an order, and what an order is payable for, both rest on the link between a receipt and its order, and this
# route did not hold it: a receipt reopened a closed order, and a receipt from one supplier was billed to another
# supplier's order. The order's own route (POST /purchase_orders/:id/receive) always checked the order's status.
RSpec.describe "A goods receipt that names a purchase order", type: :request do
  let!(:owner) { signup_business }
  let(:biz) { owner.business }
  let(:headers) { auth_headers(owner) }
  let(:branch) { within(biz) { Branch.first } }
  let!(:buns) do
    within(biz) do
      Unit.seed_defaults!
      PaymentMethod.seed_defaults!(biz) unless PaymentMethod.exists?
      StockSection.default_for(branch)
      StockItem.create!(name: "Bun", sku: "BUN", base_unit: Unit.find_by!(code: "pcs"))
    end
  end

  def supplier!(name)
    api_post "/api/v1/suppliers", { name: name }, headers: headers
    json[:id]
  end

  def order!(supplier, quantity: 100, send: true)
    api_post "/api/v1/purchase_orders", { supplier_id: supplier, lines: [ { stock_item_id: buns.id, quantity: quantity, unit_cost_minor: 2_000 } ], send: send }, headers: headers
    expect(response).to have_http_status(:created), response.body
    json
  end

  # The direct route, as a hand-made API call sends it.
  def receipt!(supplier, po, quantity:, cost: 2_000, line: po && po[:lines].first[:id])
    api_post "/api/v1/goods_receipts", { supplier_id: supplier, purchase_order_id: po && po[:id], lines: [ { stock_item_id: buns.id, quantity: quantity, unit_cost_minor: cost, purchase_order_line_id: line } ] }, headers: headers
  end

  def shown(po)
    get "/api/v1/purchase_orders/#{po[:id]}", headers: headers
    json
  end

  def refused!(status, code)
    expect(response).to have_http_status(status), response.body
    expect(json[:error][:code]).to eq(code)
  end

  def level = within(biz) { StockLevel.where(stock_item_id: buns.id).sum(:quantity) }
  def balance(id) = within(biz) { Supplier.find(id).balance_minor }

  it "is refused when the order was placed with another supplier" do
    a = supplier!("Bakery A")
    b = supplier!("Bakery B")
    po = order!(a)

    receipt!(b, po, quantity: 100, cost: 9_000)
    refused!(:unprocessable_content, "goods_receipt.order_supplier")
    expect(json[:error][:message]).to include(po[:label], "Bakery A", "Bakery B")
    expect(shown(po)).to include(status: "sent", payable_minor: 200_000, due_minor: 200_000)
    expect(balance(a)).to eq(0)
    expect(balance(b)).to eq(0)
    expect(level).to eq(0)
    expect(within(biz) { GoodsReceipt.count }).to eq(0)
  end

  it "is refused on an order that was closed, received in full, cancelled or never sent" do
    sup = supplier!("Metro")
    closed = order!(sup, quantity: 10)
    api_post "/api/v1/purchase_orders/#{closed[:id]}/receive", { lines: [ { purchase_order_line_id: closed[:lines].first[:id], quantity: 3, unit_cost_minor: 2_000 } ] }, headers: headers
    expect(response).to have_http_status(:created), response.body
    api_post "/api/v1/purchase_orders/#{closed[:id]}/close", { reason: "No more will come" }, headers: headers
    expect(json).to include(status: "received", payable_minor: 6_000)

    receipt!(sup, closed, quantity: 1)
    refused!(:conflict, "purchase_order.status")
    expect(json[:error][:message]).to include(closed[:label], "without an order")
    expect(shown(closed)).to include(status: "received", payable_minor: 6_000)
    expect(shown(closed)[:lines].first).to include(received_base_qty: "3.0")

    cancelled = order!(sup)
    api_post "/api/v1/purchase_orders/#{cancelled[:id]}/cancel", { reason: "Ordered twice" }, headers: headers
    receipt!(sup, cancelled, quantity: 100)
    refused!(:conflict, "purchase_order.status")

    draft = order!(sup, send: false)
    receipt!(sup, draft, quantity: 100)
    refused!(:conflict, "purchase_order.status")
    expect(json[:error][:message]).to include("Send")
    expect(shown(draft)[:status]).to eq("draft")

    expect(level).to eq(3)
    expect(balance(sup)).to eq(6_000)
    expect(within(biz) { GoodsReceipt.count }).to eq(1)
  end

  it "is refused when a line names a line of another order, an order line with no order, or a line of the order with another item" do
    sup = supplier!("Metro")
    mine = order!(sup)
    other = order!(sup)
    cola = within(biz) { StockItem.create!(name: "Cola", sku: "COLA", base_unit: Unit.find_by!(code: "pcs")) }

    receipt!(sup, mine, quantity: 100, line: other[:lines].first[:id])
    refused!(:unprocessable_content, "goods_receipt.order_line")
    expect(json[:error][:message]).to include(mine[:label])
    receipt!(sup, nil, quantity: 100, line: other[:lines].first[:id])
    refused!(:unprocessable_content, "goods_receipt.order_line")
    receipt!(sup, mine, quantity: 100, line: "not-an-id")
    refused!(:unprocessable_content, "goods_receipt.order_line")
    # 100 cola would have counted as 100 buns received on the order.
    api_post "/api/v1/goods_receipts", { supplier_id: sup, purchase_order_id: mine[:id], lines: [ { stock_item_id: cola.id, quantity: 100, unit_cost_minor: 2_000, purchase_order_line_id: mine[:lines].first[:id] } ] }, headers: headers
    refused!(:unprocessable_content, "goods_receipt.order_line")

    [ mine, other ].each do |po|
      expect(shown(po)).to include(status: "sent")
      expect(shown(po)[:lines].first).to include(received_base_qty: "0.0")
    end
    expect(level).to eq(0)
    expect(balance(sup)).to eq(0)
    expect(within(biz) { GoodsReceipt.count }).to eq(0)
  end

  it "is taken on an open order of the same supplier, and the order's own route still receives a draft" do
    sup = supplier!("Metro")
    po = order!(sup)
    receipt!(sup, po, quantity: 40)
    expect(response).to have_http_status(:created), response.body
    expect(json).to include(purchase_order_id: po[:id], total_minor: 80_000)
    expect(shown(po)).to include(status: "partial", payable_minor: 200_000)
    receipt!(sup, po, quantity: 60)
    expect(response).to have_http_status(:created), response.body
    expect(shown(po)).to include(status: "received", payable_minor: 200_000, due_minor: 200_000)

    # A receipt with no order and no order line is a plain goods receipt, as before.
    receipt!(sup, nil, quantity: 5, line: nil)
    expect(response).to have_http_status(:created), response.body
    expect(json[:purchase_order_id]).to be_nil

    draft = order!(sup, send: false)
    api_post "/api/v1/purchase_orders/#{draft[:id]}/receive", {}, headers: headers
    expect(response).to have_http_status(:created), response.body
    expect(json[:purchase_order][:status]).to eq("received")
    expect(level).to eq(205)
  end
end
