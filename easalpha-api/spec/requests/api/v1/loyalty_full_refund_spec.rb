require "rails_helper"

# Review of 29 Dec 2026 (orders-payments-server-8). Two defects in the points of a paid order:
# - earning took the points discount off the total, which is already net of it, so the redeemed amount came off twice
#   (docs/FLOWS.md 11: points are earned per rupees spent);
# - a full refund left the points the order earned with the customer and did not give back the points spent on it,
#   while a void of the same order gave them back.
RSpec.describe "Loyalty points of a paid and of a fully refunded order", type: :request do
  let!(:owner) { signup_business }
  let(:biz) { owner.business }
  let!(:m) { build_menu!(biz) } # Zinger Burger Rs 450 and Chai Rs 80
  let(:headers) { auth_headers(owner) }
  let(:sara) { within(biz) { Customer.create!(name: "Sara", phone: "+923001112233", loyalty_points: 1000) } }

  before do
    within(biz) do
      PaymentMethod.seed_defaults!(biz) unless PaymentMethod.exists?
      Setting.write!(biz, { "tax.enabled" => false })
    end
    api_patch "/api/v1/loyalty/settings", { loyalty_enabled: true, loyalty_rupees_per_point: 100, loyalty_point_value_minor: 100, loyalty_min_redeem_points: 50, loyalty_max_redeem_percent: 50 }, headers: headers
    expect(response).to have_http_status(:ok), response.body
  end

  def burgers!(quantity)
    api_post "/api/v1/orders", { order_type: "takeaway", customer_id: sara.id, lines: [ { product_id: m[:burger].id, quantity: quantity } ], place: true }, headers: headers
    expect(response).to have_http_status(:created), response.body
    json
  end

  def redeem!(order, points)
    api_post "/api/v1/orders/#{order[:id]}/redeem_points", { points: points }, headers: headers
    expect(response).to have_http_status(:ok), response.body
    json
  end

  def pay!(order)
    api_post "/api/v1/orders/#{order[:id]}/payments", { payments: [ { method_code: "cash", amount_minor: order[:total_minor] } ] }, headers: headers
    expect(response).to have_http_status(:created), response.body
    json[:order]
  end

  def refund!(order, amount)
    api_post "/api/v1/orders/#{order[:id]}/refunds", { amount_minor: amount, method_code: "cash", reason: "Returned" }, headers: headers
    expect(response).to have_http_status(:created), response.body
    json
  end

  def rows(order) = within(biz) { LoyaltyTransaction.where(order_id: order[:id]).order(:occurred_at, :created_at).pluck(:kind, :points) }
  def points = within(biz) { sara.reload.loyalty_points }

  it "earns on what was paid: the redeemed amount comes off once" do
    o = redeem!(burgers!(4), 600) # Rs 1,800 less Rs 600 in points
    expect(o[:total_minor]).to eq(120_000)
    pay!(o)
    expect(rows(o)).to eq([ [ "redeem", -600 ], [ "earn", 12 ] ])
    expect(points).to eq(412)
  end

  it "earns the same as an order of the same amount with no points on it (control)" do
    o = burgers!(2) # Rs 900
    pay!(o)
    expect(rows(o)).to eq([ [ "earn", 9 ] ])
  end

  it "takes back the points a fully refunded order earned and gives back the points spent on it" do
    o = redeem!(burgers!(4), 600)
    pay!(o)
    refund!(o, 120_000)
    expect(json[:order][:status]).to eq("refunded")
    expect(rows(o).map(&:first)).to contain_exactly("redeem", "earn", "earn", "refund")
    expect(rows(o).sum(&:last)).to eq(0) # nothing earned, nothing spent
    expect(points).to eq(1000)
  end

  it "keeps the points while only a part is refunded, and settles them once when the rest goes back" do
    o = redeem!(burgers!(4), 600)
    pay!(o)
    refund!(o, 20_000)
    expect(json[:order][:status]).not_to eq("refunded")
    expect(points).to eq(412)
    refund!(o, 100_000)
    expect(json[:order][:status]).to eq("refunded")
    expect(points).to eq(1000)
    expect(rows(o).size).to eq(4)
  end
end
