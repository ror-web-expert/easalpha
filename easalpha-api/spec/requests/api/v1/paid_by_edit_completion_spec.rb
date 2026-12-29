require "rails_helper"

# Review of 29 Dec 2026 (orders-payments-server-5): an order whose total fell to what was already paid (a line taken off
# after a part payment) can take no further payment, so the till completes it with POST /orders/:id/complete. That
# path gave the receipt number and nothing else a paid order gets (docs/FLOWS.md 5: customer order count and spend,
# loyalty points, the tax invoice). The sale was never reported to the tax authority and the customer never saw it.
RSpec.describe "An order paid in full through an edit, then completed", type: :request do
  let!(:owner) { signup_business }
  let(:biz) { owner.business }
  let!(:m) { build_menu!(biz) } # Zinger Burger Rs 450 and Chai Rs 80, 16% on top
  let(:headers) { auth_headers(owner) }
  let(:branch) { within(biz) { Branch.first } }
  let(:sara) { within(biz) { Customer.create!(name: "Sara", phone: "+923001112233") } }

  before do
    within(biz) do
      PaymentMethod.seed_defaults!(biz) unless PaymentMethod.exists?
      branch.update!(tax_registration: { "authority" => "pra", "ntn" => "1234567", "pos_id" => "P1" })
    end
    api_patch "/api/v1/loyalty/settings", { loyalty_enabled: true, loyalty_rupees_per_point: 100 }, headers: headers
    expect(response).to have_http_status(:ok), response.body
  end

  def order!(lines, **extra)
    api_post "/api/v1/orders", { order_type: "takeaway", customer_id: sara.id, lines: lines, place: true, **extra }, headers: headers
    expect(response).to have_http_status(:created), response.body
    json
  end

  def pay!(order, amount)
    api_post "/api/v1/orders/#{order[:id]}/payments", { payments: [ { method_code: "cash", amount_minor: amount } ] }, headers: headers
    expect(response).to have_http_status(:created), response.body
    json[:order]
  end

  def complete!(order)
    api_post "/api/v1/orders/#{order[:id]}/complete", {}, headers: headers
    expect(response).to have_http_status(:ok), response.body
    json
  end

  def seen(order) = within(biz) { s = sara.reload; { orders: s.orders_count, spent: s.net_spent_minor, last: s.last_order_at.present?, points: s.loyalty_points, invoices: TaxInvoice.where(order_id: order[:id]).count } }

  it "counts the order for the customer, gives the points and queues the tax invoice" do
    o = order!([ { product_id: m[:burger].id, quantity: 2 }, { product_id: m[:chai].id, quantity: 1 } ])
    expect(o[:total_minor]).to eq(113_680) # Rs 1,136.80
    o = pay!(o, 104_400) # the two burgers
    expect(o).to include(status: "placed", payment_status: "partial")

    burgers = o[:items].select { |i| i[:name].include?("Burger") }.map { |i| { id: i[:id], product_id: i[:product_id], quantity: i[:quantity] } }
    api_patch "/api/v1/orders/#{o[:id]}", { order_type: "takeaway", lines: burgers }, headers: headers
    expect(json).to include(status: "placed", payment_status: "paid", total_minor: 104_400, paid_minor: 104_400)

    done = complete!(o)
    expect(done[:status]).to eq("closed")
    expect(done[:receipt_number]).to be_present
    expect(seen(o)).to eq(orders: 1, spent: 104_400, last: true, points: 10, invoices: 1)
  end

  it "counts a reopened order once, however often it is completed" do
    o = order!([ { product_id: m[:burger].id, quantity: 2 }, { product_id: m[:chai].id, quantity: 1 } ])
    o = pay!(o, 104_400)
    burgers = o[:items].select { |i| i[:name].include?("Burger") }.map { |i| { id: i[:id], product_id: i[:product_id], quantity: i[:quantity] } }
    api_patch "/api/v1/orders/#{o[:id]}", { order_type: "takeaway", lines: burgers }, headers: headers
    complete!(o)
    api_post "/api/v1/orders/#{o[:id]}/reopen", { reason: "Wrong table" }, headers: headers
    expect(response).to have_http_status(:ok), response.body
    complete!(o)
    expect(seen(o)).to eq(orders: 1, spent: 104_400, last: true, points: 10, invoices: 1)
  end

  it "gives the same as the order paid in one payment (control)" do
    o = order!([ { product_id: m[:burger].id, quantity: 2 } ])
    pay!(o, o[:total_minor])
    expect(seen(o)).to eq(orders: 1, spent: 104_400, last: true, points: 10, invoices: 1)
  end

  it "leaves a free order as it was: no spend, no points, no tax invoice" do
    o = order!([ { product_id: m[:chai].id, quantity: 1 } ], is_staff_meal: true, staff_meal_reason: "Shift meal")
    expect(o[:total_minor]).to eq(0)
    complete!(o)
    expect(seen(o)).to include(spent: 0, points: 0, invoices: 0)
  end
end
