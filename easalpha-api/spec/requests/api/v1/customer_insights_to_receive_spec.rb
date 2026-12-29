require "rails_helper"

# 29 Dec 2026 review (ledger-screens-6): Customer Insights showed "To receive" as the sum of every balance, so money
# customers had paid in advance was taken off what the others owe; the Customers page and AR Aging count only what is
# owed, and the card contradicted its own "with a balance" count.
RSpec.describe "Customer Insights: To receive", type: :request do
  let!(:owner) { signup_business }
  let(:biz) { owner.business }
  let(:headers) { auth_headers(owner) }

  before { within(biz) { PaymentMethod.seed_defaults!(biz) unless PaymentMethod.exists? } }

  def customer!(name, phone)
    api_post "/api/v1/customers", { name: name, phone: phone }, headers: headers
    expect(response).to have_http_status(:created), response.body
    json
  end

  def get_json(path)
    get path, headers: headers
    expect(response).to have_http_status(:ok), response.body
    json
  end

  it "counts only what is owed, as the Customers page and AR Aging do, and never goes below zero" do
    ali = customer!("Ali Raza", "03001000001")
    bilal = customer!("Bilal Ahmed", "03001000002")
    api_post "/api/v1/customers/#{ali[:id]}/adjustments", { kind: "opening", amount_minor: 100_000, reason: "Old register" }, headers: headers
    expect(response).to have_http_status(:created), response.body
    api_post "/api/v1/customers/#{bilal[:id]}/payments", { amount_minor: 40_000, method_code: "cash" }, headers: headers # Rs 400 in advance
    expect(response).to have_http_status(:created), response.body

    insights = get_json("/api/v1/customers/insights")
    expect(insights[:rows].to_h { |r| [ r[:customer][:name], r[:balance_minor] ] }).to eq("Ali Raza" => 100_000, "Bilal Ahmed" => -40_000) # each row keeps its own balance
    expect(insights[:totals]).to include(balance_minor: 100_000, with_balance: 1)
    expect(get_json("/api/v1/customers/ledger_summary")).to include(total_outstanding_minor: 100_000, customers_with_due: 1)
    expect(get_json("/api/v1/customers/aging")[:totals][:total]).to eq(100_000)

    api_post "/api/v1/customers/#{ali[:id]}/payments", { amount_minor: 100_000, method_code: "cash" }, headers: headers
    expect(response).to have_http_status(:created), response.body
    expect(get_json("/api/v1/customers/insights")[:totals]).to include(balance_minor: 0, with_balance: 0) # only the advance is left
  end
end
