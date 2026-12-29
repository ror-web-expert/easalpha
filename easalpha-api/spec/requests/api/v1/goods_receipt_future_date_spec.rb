require "rails_helper"

# 29 Dec 2026 review (purchasing-server-9): a goods receipt cannot be dated in the future, like any stock document.
RSpec.describe "Goods receipt dated in the future", type: :request do
  let!(:owner) { signup_business }
  let(:biz) { owner.business }
  let(:headers) { auth_headers(owner) }
  let(:branch) { within(biz) { Branch.first } }
  let(:today) { today_for(biz) }

  def seed!
    within(biz) do
      Unit.seed_defaults!
      PaymentMethod.seed_defaults!(biz) unless PaymentMethod.exists?
      StockSection.default_for(branch)
      StockItem.create!(name: "Bun", sku: "BUN", base_unit: Unit.find_by!(code: "pcs"))
    end
  end

  def supplier!
    api_post "/api/v1/suppliers", { name: "Metro" }, headers: headers
    json[:id]
  end

  it "refuses a mistyped year on a direct receipt and on a purchase order's receipt, and moves nothing" do
    buns = seed!
    sup = supplier!
    api_post "/api/v1/goods_receipts", { supplier_id: sup, received_on: (today + 400).to_s, lines: [ { stock_item_id: buns.id, quantity: 100, unit_cost_minor: 9_900 } ] }, headers: headers
    expect(response).to have_http_status(:conflict), response.body
    expect(json[:error][:code]).to eq("goods_receipt.future_date")
    expect(json[:error][:message]).to include("Choose today or an earlier date")

    api_post "/api/v1/purchase_orders", { supplier_id: sup, lines: [ { stock_item_id: buns.id, quantity: 10, unit_cost_minor: 2_000 } ], send: true }, headers: headers
    po = json[:id]
    api_post "/api/v1/purchase_orders/#{po}/receive", { received_on: (today + 2).to_s }, headers: headers
    expect(response).to have_http_status(:conflict), response.body
    expect(json[:error][:code]).to eq("goods_receipt.future_date")

    within(biz) do
      expect(GoodsReceipt.count).to eq(0)
      expect(SupplierPriceHistory.count).to eq(0)
      expect(Supplier.find(sup).balance_minor).to eq(0)
      expect(StockLevel.where(stock_item_id: buns.id).sum(:quantity)).to eq(0)
      expect(PurchaseOrder.find(po).status).to eq("sent")
    end

    # The real price today is the one a new order line is pre-filled with.
    api_post "/api/v1/goods_receipts", { supplier_id: sup, received_on: (today - 1).to_s, lines: [ { stock_item_id: buns.id, quantity: 100, unit_cost_minor: 2_000 } ] }, headers: headers
    expect(response).to have_http_status(:created), response.body
    api_post "/api/v1/purchase_orders", { supplier_id: sup, lines: [ { stock_item_id: buns.id, quantity: 10 } ] }, headers: headers
    expect(json[:lines].first[:unit_cost_minor]).to eq(2_000)
  end

  it "takes the calendar date at the branch after midnight, when the business day is still yesterday" do
    buns = seed!
    sup = supplier!
    travel_to Time.zone.parse("2026-12-29 20:30:00 UTC") do # 01:30 on 30 Dec in Karachi; the business day is 29 Dec
      h = auth_headers(owner)
      expect(today_for(biz).to_s).to eq("2026-12-29")
      api_post "/api/v1/goods_receipts", { supplier_id: sup, received_on: "2026-12-30", lines: [ { stock_item_id: buns.id, quantity: 5, unit_cost_minor: 2_000 } ] }, headers: h
      expect(response).to have_http_status(:created), response.body
      expect(json).to include(received_on: "2026-12-30", business_day: "2026-12-29")
      api_post "/api/v1/goods_receipts", { supplier_id: sup, received_on: "2026-12-31", lines: [ { stock_item_id: buns.id, quantity: 5, unit_cost_minor: 2_000 } ] }, headers: h
      expect(response).to have_http_status(:conflict), response.body
      expect(json[:error][:code]).to eq("goods_receipt.future_date")
    end
  end
end
