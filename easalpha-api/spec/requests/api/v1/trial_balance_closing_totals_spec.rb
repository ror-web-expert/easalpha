require "rails_helper"

# 29 Dec 2026 review: the Trial Balance said Balanced when the period's debits equalled its credits, while its own
# opening and closing totals differed. Every automatic voucher is balanced by construction, so the one thing that can
# unbalance the books (an opening balance typed on a chart account with no other side) never turned the badge red.
RSpec.describe "Trial Balance: balanced follows the opening and closing totals too", type: :request do
  let!(:owner) { signup_business }
  let(:biz) { owner.business }
  let(:headers) { auth_headers(owner) }
  let(:m) { build_menu!(biz) }
  let(:today) { today_for(biz) }

  before { within(biz) { PaymentMethod.seed_defaults!(biz) unless PaymentMethod.exists? } }

  def account(code)
    get "/api/v1/finance/accounts", headers: headers
    json[:data].find { |a| a[:code] == code }
  end

  def trial_balance
    get "/api/v1/finance/trial_balance?from=#{today}&to=#{today}", headers: headers
    expect(response).to have_http_status(:ok), response.body
    json
  end

  it "is out of balance while an opening balance has no other side, and balanced once it has" do
    api_post "/api/v1/orders", { order_type: "takeaway", lines: [ { product_id: m[:chai].id } ], place: true }, headers: headers
    api_post "/api/v1/orders/#{json[:id]}/payments", { payments: [ { method_code: "cash", amount_minor: json[:total_minor] } ] }, headers: headers
    expect(response).to have_http_status(:created), response.body
    expect(trial_balance[:balanced]).to be(true)

    api_patch "/api/v1/finance/accounts/#{account('1510')[:id]}", { opening_balance_minor: 50_000_000 }, headers: headers
    expect(response).to have_http_status(:ok), response.body
    tb = trial_balance
    expect(tb[:totals][:debit_minor]).to eq(tb[:totals][:credit_minor]) # the period itself is balanced
    expect(tb[:totals][:closing_debit_minor] - tb[:totals][:closing_credit_minor]).to eq(50_000_000)
    expect(tb[:balanced]).to be(false)
    get "/api/v1/finance/balance_sheet?as_of=#{today}", headers: headers
    expect(json[:balanced]).to be(false) # the two statements now agree

    # The other side, typed on Owner's Capital as the Chart of Accounts form expects.
    api_patch "/api/v1/finance/accounts/#{account('3010')[:id]}", { opening_balance_minor: 50_000_000 }, headers: headers
    tb = trial_balance
    expect(tb[:totals][:closing_debit_minor]).to eq(tb[:totals][:closing_credit_minor])
    expect(tb[:balanced]).to be(true)
    get "/api/v1/finance/balance_sheet?as_of=#{today}", headers: headers
    expect(json[:balanced]).to be(true)
  end
end
