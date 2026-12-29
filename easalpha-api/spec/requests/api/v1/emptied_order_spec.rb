require "rails_helper"

# Review of 29 Dec 2026 (orders-payments-server-2). docs/FLOWS.md 14: a cashier must not cancel sales alone; a void
# needs orders.void or a manager PIN, and a reason. A cashier refused a void could save a sent order with no lines
# (every line cancelled, total Rs 0) and complete it: no PIN, no reason, no void record, a receipt number for nothing.
RSpec.describe "A sent order saved with no items", type: :request do
  let!(:owner) { signup_business }
  let(:biz) { owner.business }
  let!(:m) { build_menu!(biz) }
  let(:device) { within(biz) { Device.create!(branch: Branch.first, name: "Till", kind: "till", paired_at: Time.current) } }
  let(:cashier) { add_member!(biz, "cashier", pin: "1111") }
  let(:pos) { auth_headers(cashier, app: "pos", device: device) }
  let(:headers) { auth_headers(owner) }

  before { within(biz) { PaymentMethod.seed_defaults!(biz) unless PaymentMethod.exists? } }

  def sent_order(as: pos)
    api_post "/api/v1/orders", { order_type: "takeaway", lines: [ { product_id: m[:burger].id, quantity: 2 }, { product_id: m[:chai].id, quantity: 1 } ], place: true }, headers: as
    expect(response).to have_http_status(:created), response.body
    json
  end

  it "is refused: taking every item off is a void" do
    o = sent_order
    api_post "/api/v1/orders/#{o[:id]}/void", { reason: "Customer left" }, headers: pos
    expect(response).to have_http_status(:forbidden)
    expect(json[:error][:code]).to eq("approval.required")

    api_patch "/api/v1/orders/#{o[:id]}", { order_type: "takeaway", lines: [] }, headers: pos
    expect(response).to have_http_status(:conflict), response.body
    expect(json[:error][:code]).to eq("order.empty")
    expect(json[:error][:message]).to include("Void")
    within(biz) do
      order = Order.find(o[:id])
      expect(order.active_items.size).to eq(2)
      expect(order.total_minor).to eq(113_680)
    end
    # The owner is told the same: an emptied order has no reason and no void record, whoever empties it.
    api_patch "/api/v1/orders/#{o[:id]}", { order_type: "takeaway", lines: [] }, headers: headers
    expect(json[:error][:code]).to eq("order.empty")
  end

  it "still lets a cashier take off all but one item, and empty a draft" do
    o = sent_order
    chai = o[:items].find { |i| i[:name] == "Chai" }
    api_patch "/api/v1/orders/#{o[:id]}", { order_type: "takeaway", lines: [ { id: chai[:id], product_id: m[:chai].id, quantity: 1 } ] }, headers: pos
    expect(response).to have_http_status(:ok), response.body
    expect(json[:total_minor]).to eq(9_280)

    api_post "/api/v1/orders", { order_type: "takeaway", lines: [ { product_id: m[:chai].id, quantity: 1 } ] }, headers: pos
    draft = json
    api_patch "/api/v1/orders/#{draft[:id]}", { order_type: "takeaway", lines: [] }, headers: pos
    expect(response).to have_http_status(:ok), response.body
  end

  it "does not complete an order that has no items left (one emptied before this rule)" do
    o = sent_order
    within(biz) do
      order = Order.find(o[:id])
      order.items.update_all(status: "cancelled", cancelled_reason: "removed")
      Orders::Pricing.recalculate!(order.reload)
      Orders::Pricing.save_all!(order)
    end
    api_post "/api/v1/orders/#{o[:id]}/complete", {}, headers: pos
    expect(response).to have_http_status(:conflict), response.body
    expect(json[:error][:code]).to eq("order.empty")
    api_post "/api/v1/orders/#{o[:id]}/void", { reason: "Customer left" }, headers: headers
    expect(response).to have_http_status(:ok), response.body
    expect(json[:status]).to eq("voided")
  end
end
