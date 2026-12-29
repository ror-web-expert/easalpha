require "rails_helper"

# 29 Dec 2026 review (cash-finance-server-3): the Cash Flow statement read every shift float and cash in taken from
# the safe as an owner contribution and every drop to the safe as an owner withdrawal.
RSpec.describe "Cash Flow: floats, cash in and drops between a drawer and the safe", type: :request do
  let!(:owner) { signup_business }
  let(:biz) { owner.business }
  let!(:m) { build_menu!(biz) }
  let(:headers) { auth_headers(owner) }
  let(:today) { today_for(biz) }
  let(:cashier) { add_member!(biz, "cashier", pin: "1111") }
  let(:till) { within(biz) { Device.create!(branch: Branch.first, name: "Till 1", kind: "till", paired_at: Time.current, code: "DT1") } }

  before { within(biz) { PaymentMethod.seed_defaults!(biz) unless PaymentMethod.exists? } }

  def pos = auth_headers(cashier, app: "pos", device: till)

  def cash_flow
    get "/api/v1/finance/cash_flow?from=#{today}&to=#{today}", headers: headers
    expect(response).to have_http_status(:ok), response.body
    json
  end

  # What the journal holds on an account, credits less debits (an equity account's own side).
  def equity(code)
    within(biz) do
      account = GlAccount.find_by(code: code)
      account ? JournalLine.where(gl_account_id: account.id).sum("credit_minor - debit_minor").to_i : 0
    end
  end

  def open_shift(float)
    api_post "/api/v1/shifts", { opening_cash_minor: float }, headers: pos
    expect(response).to have_http_status(:created), response.body
    json
  end

  def movement(shift, kind, amount)
    api_post "/api/v1/shifts/#{shift[:id]}/cash_movements", { kind: kind, amount_minor: amount, reason: "test" }, headers: headers
    expect(response).to have_http_status(:created), response.body
  end

  it "counts as the owner's only what the books put on Owner's Capital and Drawings" do
    first = open_shift(500_000) # the safe is empty: this float is the owner's money
    api_post "/api/v1/shifts/#{first[:id]}/close", { counted_cash_minor: 500_000 }, headers: pos
    expect(response).to have_http_status(:ok), response.body
    api_post "/api/v1/shifts/#{first[:id]}/settle", {}, headers: headers
    expect(response).to have_http_status(:ok), response.body

    second = open_shift(500_000) # out of the safe: no new money
    api_post "/api/v1/orders", { order_type: "walk_in", lines: [ { product_id: m[:burger].id, quantity: 20 } ], place: true }, headers: pos
    order = json
    expect(order[:total_minor]).to eq(1_044_000)
    api_post "/api/v1/orders/#{order[:id]}/payments", { payments: [ { method_code: "cash", amount_minor: order[:total_minor], tendered_minor: order[:total_minor] } ] }, headers: pos
    expect(response).to have_http_status(:created), response.body
    movement(second, "drop", 800_000)

    cf = cash_flow
    expect(cf[:financing]).to include(contributions_minor: 500_000, withdrawals_minor: 0, total_minor: 500_000)
    expect(cf[:operating][:sales_minor]).to eq(1_044_000)
    expect(cf[:net_change_minor]).to eq(1_544_000)
    expect(cf[:transfers_net_minor]).to eq(0)
    expect(cf[:closing_cash_minor]).to eq(1_544_000)
    expect(cf[:closing_cash_minor]).to eq(cf[:accounts_balance_minor])
    expect(equity("3010")).to eq(500_000)
    expect(equity("3020")).to eq(0)

    # A cash in bigger than the safe holds: the safe gives its Rs 8,000 and the other Rs 2,000 is the owner's.
    movement(second, "cash_in", 1_000_000)
    # A cash out is the owner taking money.
    movement(second, "cash_out", 100_000)
    cf = cash_flow
    expect(equity("3010")).to eq(700_000)
    expect(equity("3020")).to eq(-100_000)
    expect(cf[:financing]).to include(contributions_minor: 700_000, withdrawals_minor: -100_000, total_minor: 600_000)
    expect(cf[:transfers_net_minor]).to eq(0)
    expect(cf[:net_change_minor]).to eq(1_644_000)
    expect(cf[:closing_cash_minor]).to eq(cf[:accounts_balance_minor])
  end

  it "still shows a transfer between two company accounts as a transfer, and a deposit as the owner's" do
    cash, bank = within(biz) { [ PaymentAccount.find_by!(kind: "cash"), PaymentAccount.find_by!(kind: "bank") ] }
    api_post "/api/v1/payment_accounts/#{cash.id}/adjust", { kind: "deposit", amount_minor: 300_000, note: "Owner put in" }, headers: headers
    expect(response).to have_http_status(:ok), response.body
    api_post "/api/v1/payment_accounts/#{cash.id}/transfer", { to_account_id: bank.id, amount_minor: 100_000, note: "banked" }, headers: headers
    expect(response).to have_http_status(:ok), response.body

    cf = cash_flow
    expect(cf[:financing]).to include(contributions_minor: 300_000, withdrawals_minor: 0)
    expect(cf[:transfers_net_minor]).to eq(0)
    expect(cf[:closing_cash_minor]).to eq(300_000)
  end
end
