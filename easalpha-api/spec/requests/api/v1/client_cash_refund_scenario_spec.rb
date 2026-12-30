require "rails_helper"

# The client's own test, 30 Dec 2026 ("Issue 2: cash refunds not deducted from cashier's drawer" and "Issue 7:
# incorrect payment method reporting"), with its figures: a till opened with Rs 1,000, two cash sales (Rs 600), one
# cash refund of Rs 300, then the shift closed. The client saw an expected cash of Rs 1,600, a Z report with zero
# refunds and a cash row of Rs 600 with no refund beside it.
#
# On the live server that refund (29 Dec 2026 20:43 UTC) was made by the Owner, who had no till open, and it was
# saved with no till: the cash went to the company cash account, so the cashier's expected cash stayed at Rs 1,600
# and the Z report, which counts the refunds of its shift, had none. A cash refund now names the till it leaves.
RSpec.describe "The client's cash refund test, with its figures", type: :request do
  let!(:owner) { signup_business }
  let(:biz) { owner.business }
  let!(:m) { build_menu!(biz, with_tax: false) }
  let(:cashier) { add_member!(biz, "cashier") }
  let(:till) { auth_headers(cashier, app: "pos") }
  let(:admin) { auth_headers(owner) }
  let(:day) { today_for(biz) }
  let(:range) { "from=#{day}&to=#{day}" }

  before do
    within(biz) do
      PaymentMethod.seed_defaults!(biz) unless PaymentMethod.exists?
      m[:burger].update!(base_price_minor: 30_000) # Rs 300, no tax
    end
  end

  def sale!
    api_post "/api/v1/orders", { order_type: "walk_in", lines: [ { product_id: m[:burger].id } ], place: true }, headers: till
    expect(response).to have_http_status(:created), response.body
    order = json
    expect(order[:total_minor]).to eq(30_000)
    api_post "/api/v1/orders/#{order[:id]}/payments", { payments: [ { method_code: "cash", amount_minor: 30_000 } ] }, headers: till
    expect(response).to have_http_status(:created), response.body
    order
  end

  def read(path, headers = admin)
    get "/api/v1/#{path}", headers: headers
    expect(response).to have_http_status(:ok), "#{path}: #{response.body}"
    json
  end

  def close_and_check!(shift)
    expect(read("shifts/#{shift[:id]}/z_report")[:cash][:expected_minor]).to eq(130_000) # Rs 1,000 + 600 - 300, before the close

    api_post "/api/v1/shifts/#{shift[:id]}/close", { counted_cash_minor: 130_000 }, headers: till
    expect(response).to have_http_status(:ok), response.body
    expect(json).to include(expected_cash_minor: 130_000, counted_cash_minor: 130_000)

    z = read("shifts/#{shift[:id]}/z_report")
    expect(z[:refunds]).to eq(count: 1, amount_minor: 30_000)
    expect(z[:by_payment_method]).to eq(cash: 60_000)
    expect(z[:refunds_by_payment_method]).to eq(cash: 30_000)
    expect(z[:cash]).to include(expected_minor: 130_000, counted_minor: 130_000, over_short_minor: 0) # no shortage

    # Issue 7: cash took Rs 600, gave Rs 300 back and keeps Rs 300, on the financial report and the others.
    expect(read("reports/arfapos/financial?#{range}")[:refunds_by_payment_method]).to eq(cash: 30_000)
    expect(read("reports/overview?#{range}")[:refunds_by_payment_method]).to eq(cash: 30_000)
    grand = read("reports/grand_spec?#{range}")
    expect(grand[:methods].map { |r| r.slice(:method, :amount_minor, :refunds_minor, :net_minor) }).to eq([ { method: "cash", amount_minor: 60_000, refunds_minor: 30_000, net_minor: 30_000 } ])
  end

  it "takes the Owner's cash refund, made with no till of his own, out of the cashier's drawer" do
    api_post "/api/v1/shifts", { opening_cash_minor: 100_000 }, headers: till
    expect(response).to have_http_status(:created), response.body
    shift = json
    first = sale!
    sale!

    api_post "/api/v1/orders/#{first[:id]}/refunds", { amount_minor: 30_000, method_code: "cash", reason: "client test" }, headers: admin
    expect(response).to have_http_status(:created), response.body
    expect(within(biz) { Refund.last.shift_id }).to eq(shift[:id])

    close_and_check!(shift)
  end

  it "does the same for a refund the cashier makes at the till with a manager's PIN" do
    add_member!(biz, "manager", pin: "4321")
    api_post "/api/v1/shifts", { opening_cash_minor: 100_000 }, headers: till
    shift = json
    first = sale!
    sale!

    api_post "/api/v1/orders/#{first[:id]}/refunds", { amount_minor: 30_000, method_code: "cash", reason: "client test" }, headers: till
    expect(response).to have_http_status(:forbidden), response.body # a cashier cannot refund alone
    api_post "/api/v1/orders/#{first[:id]}/refunds", { amount_minor: 30_000, method_code: "cash", reason: "client test", approver_pin: "4321" }, headers: till
    expect(response).to have_http_status(:created), response.body

    close_and_check!(shift)
  end
end
