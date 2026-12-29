require "rails_helper"

# 30 Dec 2026, the client's list: "refund amount deducted from sales and not from cash". At a till the refund does come
# out of the cashier's expected cash. From the admin page it did not: someone with no till open refunded in cash, the
# money went to the company cash account and no till's expected cash went down though the notes left a drawer, so the
# cashier closed short. A cash refund now names the till it leaves.
RSpec.describe "A cash refund names the till the cash leaves", type: :request do
  let!(:owner) { signup_business }
  let(:biz) { owner.business }
  let!(:m) { build_menu!(biz, with_tax: false) }
  let(:h) { auth_headers(owner) }
  let(:cashier) { add_member!(biz, "cashier") }

  before { within(biz) { PaymentMethod.seed_defaults!(biz) unless PaymentMethod.exists? } }

  def open_shift!(member)
    api_post "/api/v1/shifts", { opening_cash_minor: 0 }, headers: auth_headers(member, app: "pos")
    expect(response).to have_http_status(:created), response.body
    json
  end

  def sale!(headers)
    api_post "/api/v1/orders", { order_type: "walk_in", lines: [ { product_id: m[:burger].id } ], place: true }, headers: headers
    expect(response).to have_http_status(:created), response.body
    order = json
    api_post "/api/v1/orders/#{order[:id]}/payments", { payments: [ { method_code: "cash", amount_minor: order[:total_minor] } ] }, headers: headers
    expect(response).to have_http_status(:created), response.body
    order
  end

  def expected_cash(shift) = within(biz) { Shift.find(shift[:id]).expected_cash }
  def refund!(order, extra = {}) = api_post("/api/v1/orders/#{order[:id]}/refunds", { amount_minor: 10_000, method_code: "cash", reason: "cold food" }.merge(extra), headers: h)

  it "takes an admin's cash refund out of the only open till" do
    shift = open_shift!(cashier)
    order = sale!(auth_headers(cashier, app: "pos"))
    before = expected_cash(shift)

    refund!(order)
    expect(response).to have_http_status(:created), response.body
    expect(expected_cash(shift)).to eq(before - 10_000)
    refund = within(biz) { Refund.last }
    expect(refund.shift_id).to eq(shift[:id])
    expect(within(biz) { refund.payment_account_id }).to eq(within(biz) { Shift.find(shift[:id]).drawer_account_id })
  end

  it "asks which till when several are open, and takes the one named or the company's cash" do
    first = open_shift!(cashier)
    second = open_shift!(add_member!(biz, "cashier"))
    order = sale!(auth_headers(cashier, app: "pos"))
    cash = [ expected_cash(first), expected_cash(second) ]

    refund!(order)
    expect(response).to have_http_status(:unprocessable_content), response.body
    expect(json.dig(:error, :code)).to eq("refund.till_required")
    expect(json.dig(:error, :details, :shifts).map { |s| s[:id] }).to match_array([ first[:id], second[:id] ])
    expect(within(biz) { Refund.count }).to eq(0)

    refund!(order, shift_id: second[:id])
    expect(response).to have_http_status(:created), response.body
    expect([ expected_cash(first), expected_cash(second) ]).to eq([ cash[0], cash[1] - 10_000 ])

    refund!(order, shift_id: "none")
    expect(response).to have_http_status(:created), response.body
    expect([ expected_cash(first), expected_cash(second) ]).to eq([ cash[0], cash[1] - 10_000 ])
    expect(within(biz) { Refund.order(:created_at).last.shift_id }).to be_nil
  end

  it "refuses a till that has closed since, and leaves a card refund on no till" do
    shift = open_shift!(cashier)
    order = sale!(auth_headers(cashier, app: "pos"))
    refund!(order, shift_id: SecureRandom.uuid)
    expect(response).to have_http_status(:conflict), response.body
    expect(json.dig(:error, :code)).to eq("refund.till_closed")

    api_post "/api/v1/orders/#{order[:id]}/refunds", { amount_minor: 10_000, method_code: "card", reason: "back to the card" }, headers: h
    expect(response).to have_http_status(:created), response.body
    expect(within(biz) { Refund.last.shift_id }).to be_nil
    expect(expected_cash(shift)).to eq(order[:total_minor])
  end
end
