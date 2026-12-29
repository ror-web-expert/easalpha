require "rails_helper"

# 29 Dec 2026 review (cash-finance-server-2): an order punched with no shift (a waiter's tablet, a QR code, the
# website, Foodpanda) and paid at a till was in the Z report's payments and expected cash but not in its sales.
RSpec.describe "Z report: orders punched with no shift and paid in the shift", type: :request do
  let!(:owner) { signup_business }
  let(:biz) { owner.business }
  let!(:m) { build_menu!(biz) }
  let(:headers) { auth_headers(owner) }
  let(:cashier) { add_member!(biz, "cashier", pin: "1111") }
  let(:second_cashier) { add_member!(biz, "cashier", pin: "3333") }
  let(:waiter) { add_member!(biz, "waiter", pin: "2222") }
  let(:till) { within(biz) { Device.create!(branch: Branch.first, name: "Till 1", kind: "till", paired_at: Time.current, code: "DT1") } }
  let(:second_till) { within(biz) { Device.create!(branch: Branch.first, name: "Till 2", kind: "till", paired_at: Time.current, code: "DT2") } }
  let(:tablet) { within(biz) { Device.create!(branch: Branch.first, name: "Tab 1", kind: "tablet", paired_at: Time.current, code: "W1") } }

  before { within(biz) { PaymentMethod.seed_defaults!(biz) unless PaymentMethod.exists? } }

  def at(member, device) = auth_headers(member, app: "pos", device: device)

  def open_shift(member, device)
    api_post "/api/v1/shifts", { opening_cash_minor: 0 }, headers: at(member, device)
    expect(response).to have_http_status(:created), response.body
    json
  end

  def waiter_order
    api_post "/api/v1/orders", { order_type: "dine_in", lines: [ { product_id: m[:burger].id, quantity: 2 } ], place: true }, headers: at(waiter, tablet)
    expect(response).to have_http_status(:created), response.body
    order = json
    expect(within(biz) { Order.find(order[:id]).shift_id }).to be_nil
    order
  end

  def pay(order, amount, member, device)
    api_post "/api/v1/orders/#{order[:id]}/payments", { payments: [ { method_code: "cash", amount_minor: amount, tendered_minor: amount } ] }, headers: at(member, device)
    expect(response).to have_http_status(:created), response.body
  end

  def z_report(shift)
    get "/api/v1/shifts/#{shift[:id]}/z_report", headers: headers
    expect(response).to have_http_status(:ok), response.body
    json
  end

  it "counts a waiter's order in the sales of the shift that took its money, live and as stored at the close" do
    shift = open_shift(cashier, till)
    api_post "/api/v1/orders", { order_type: "walk_in", lines: [ { product_id: m[:chai].id } ], place: true }, headers: at(cashier, till)
    own = json
    pay(own, own[:total_minor], cashier, till)
    order = waiter_order
    expect(order[:total_minor]).to eq(104_400)
    pay(order, order[:total_minor], cashier, till)

    z = z_report(shift)
    expect(z[:orders]).to include(total: 2, paid: 2, open: 0)
    expect(z[:sales]).to include(gross_minor: 8_000 + 90_000, tax_minor: 1_280 + 14_400, net_minor: 9_280 + 104_400)
    expect(z[:by_order_type]).to eq(walk_in: 9_280, dine_in: 104_400)
    expect(z[:by_payment_method]).to eq(cash: 113_680)
    expect(z[:cash][:expected_minor]).to eq(113_680)

    api_post "/api/v1/shifts/#{shift[:id]}/close", { counted_cash_minor: 113_680 }, headers: at(cashier, till)
    expect(response).to have_http_status(:ok), response.body
    stored = z_report(shift)
    expect(stored[:sales][:net_minor]).to eq(113_680)
    expect(stored[:orders][:total]).to eq(2)
  end

  it "counts an order paid across two shifts once, in the shift that took its last payment" do
    first = open_shift(cashier, till)
    second = open_shift(second_cashier, second_till)
    order = waiter_order
    pay(order, 50_000, cashier, till)
    expect(z_report(first)[:orders]).to include(total: 1, paid: 0, open: 1)
    expect(z_report(first)[:sales][:net_minor]).to eq(0) # not a sale until it is paid in full
    pay(order, 54_400, second_cashier, second_till)

    one, two = z_report(first), z_report(second)
    expect(one[:sales][:net_minor]).to eq(0)
    expect(one[:orders][:total]).to eq(0)
    expect(one[:by_payment_method]).to eq(cash: 50_000)
    expect(two[:sales][:net_minor]).to eq(104_400)
    expect(two[:orders]).to include(total: 1, paid: 1)
    expect(two[:by_payment_method]).to eq(cash: 54_400)
  end

  it "leaves an order punched in another shift in that shift's sales" do
    first = open_shift(cashier, till)
    second = open_shift(second_cashier, second_till)
    api_post "/api/v1/orders", { order_type: "walk_in", lines: [ { product_id: m[:chai].id } ], place: true }, headers: at(cashier, till)
    own = json
    pay(own, own[:total_minor], second_cashier, second_till)

    expect(z_report(first)[:sales][:net_minor]).to eq(9_280)
    expect(z_report(second)[:sales][:net_minor]).to eq(0)
    expect(z_report(second)[:by_payment_method]).to eq(cash: 9_280)
  end

  it "counts the discounts of an order it adopted" do
    shift = open_shift(cashier, till)
    order = waiter_order
    api_post "/api/v1/orders/#{order[:id]}/discounts", { kind: "percent", value: 10, reason: "Regular" }, headers: headers
    expect(response).to have_http_status(:created).or(have_http_status(:ok)), response.body
    discounted = json
    expect(discounted[:discount_minor]).to eq(9_000)
    pay(order, discounted[:total_minor], cashier, till)

    z = z_report(shift)
    expect(z[:discounts]).to eq(count: 1, amount_minor: 9_000)
    expect(z[:sales][:discount_minor]).to eq(9_000)
    expect(z[:sales][:net_minor]).to eq(discounted[:total_minor])
  end
end
