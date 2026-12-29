require "rails_helper"

# Review of 29 Dec 2026 (ledger-server-0). docs/FLOWS.md 2.10 and 7.4: a refund to khata goes back to the account the
# money came from, up to what that person's share put there. With nobody named the refund always went to the order's
# customer, with no cap: the host of a split bill took a credit for a share that sat on another person's account, that
# person still owed it, and once the order read refunded it could no longer be given back. The same branch let a
# refund credit the walk-in customer, who has no account.
RSpec.describe "Whose account a khata refund goes back to", type: :request do
  let!(:owner) { signup_business }
  let(:biz) { owner.business }
  let!(:m) { build_menu!(biz) } # Chai Rs 80, 16% on top: Rs 92.80 a cup
  let(:headers) { auth_headers(owner) }
  let(:share) { 9_280 }
  let(:host) { within(biz) { Customer.create!(name: "Host Ali", phone: "+923001000001", credit_limit_minor: 1_000_000) } }
  let(:bilal) { within(biz) { Customer.create!(name: "Bilal Ahmed", phone: "+923001000002", credit_limit_minor: 1_000_000) } }
  let(:hamza) { within(biz) { Customer.create!(name: "Hamza Khan", phone: "+923001000003", credit_limit_minor: 1_000_000) } }

  before { within(biz) { PaymentMethod.seed_defaults!(biz) unless PaymentMethod.exists? } }

  def order!(cups, customer_id: host.id, product: m[:chai])
    api_post "/api/v1/orders", { order_type: "dine_in", customer_id: customer_id, lines: [ { product_id: product.id, quantity: cups } ], place: true }, headers: headers
    expect(response).to have_http_status(:created), response.body
    json
  end

  def pay!(order, lines)
    api_post "/api/v1/orders/#{order[:id]}/payments", { payments: lines }, headers: headers
    expect(response).to have_http_status(:created), response.body
  end

  def refund!(order, amount, method: "khata", **body)
    api_post "/api/v1/orders/#{order[:id]}/refunds", { amount_minor: amount, method_code: method, reason: "Order cancelled" }.merge(body), headers: headers
  end

  def balances = within(biz) { [ host, bilal, hamza ].map { |c| c.reload.balance_minor } }

  it "gives a share back to the one account that carries it when nobody is named" do
    o = order!(2)
    pay!(o, [ { method_code: "cash", amount_minor: share, tendered_minor: share, customer_id: host.id }, { method_code: "khata", amount_minor: share, customer_id: bilal.id } ])
    expect(balances).to eq([ 0, share, 0 ])

    # The screens send no name when one account is on the bill.
    refund!(o, share)
    expect(response).to have_http_status(:created), response.body
    expect(json[:refund][:customer_id]).to eq(bilal.id)
    refund!(o, share, method: "cash")
    expect(response).to have_http_status(:created), response.body
    expect(json[:order][:status]).to eq("refunded")
    expect(balances).to eq([ 0, 0, 0 ])
    expect(within(biz) { Balances::Rebuild.customers! }).to eq(0)
  end

  it "asks whose account when several still carry the order, the host's among them" do
    o = order!(3)
    pay!(o, [ { method_code: "khata", amount_minor: share, customer_id: host.id }, { method_code: "khata", amount_minor: share, customer_id: bilal.id }, { method_code: "khata", amount_minor: share, customer_id: hamza.id } ])
    refund!(o, share * 3)
    expect(response).to have_http_status(:conflict)
    expect(json[:error][:code]).to eq("refund.customer")
    expect(json[:error][:message]).to include("Host Ali", "Bilal Ahmed", "Hamza Khan")
    expect(balances).to eq([ share, share, share ])

    # Each named in turn; the last account left needs no name.
    refund!(o, share, customer_id: bilal.id)
    expect(response).to have_http_status(:created), response.body
    refund!(o, share, customer_id: host.id)
    expect(response).to have_http_status(:created), response.body
    refund!(o, share)
    expect(response).to have_http_status(:created), response.body
    expect(json[:refund][:customer_id]).to eq(hamza.id)
    expect(json[:order][:status]).to eq("refunded")
    expect(balances).to eq([ 0, 0, 0 ])
  end

  it "does not let the order's customer take a share that is on another person's account" do
    o = order!(2)
    pay!(o, [ { method_code: "khata", amount_minor: share, customer_id: host.id }, { method_code: "khata", amount_minor: share, customer_id: bilal.id } ])
    refund!(o, share * 2, customer_id: host.id)
    expect(response).to have_http_status(:conflict)
    expect(json[:error][:code]).to eq("refund.too_much")
    expect(json[:error][:details][:refundable_minor]).to eq(share)
    expect(json[:error][:message]).to include("Host Ali", "Rs 92.8")
    expect(balances).to eq([ share, share, 0 ])
    refund!(o, share, customer_id: host.id)
    expect(response).to have_http_status(:created), response.body
    expect(balances).to eq([ 0, share, 0 ])
  end

  it "keeps store credit for the order's customer, and does not pay the same money out again in cash" do
    o = order!(2)
    pay!(o, [ { method_code: "cash", amount_minor: share, tendered_minor: share, customer_id: host.id }, { method_code: "khata", amount_minor: share, customer_id: bilal.id } ])
    # The host asks for the cash half as credit on the account: allowed when named, up to the money the order holds.
    refund!(o, share + 1, customer_id: host.id)
    expect(json[:error][:code]).to eq("refund.too_much")
    refund!(o, share, customer_id: host.id)
    expect(response).to have_http_status(:created), response.body
    expect(balances).to eq([ -share, share, 0 ])
    # What is left is Bilal's share on his account: it cannot leave the drawer as cash.
    refund!(o, share, method: "cash")
    expect(response).to have_http_status(:conflict)
    expect(json[:error][:code]).to eq("refund.method")
    refund!(o, share)
    expect(response).to have_http_status(:created), response.body
    expect(json[:refund][:customer_id]).to eq(bilal.id)
    expect(balances).to eq([ -share, 0, 0 ])
    expect(within(biz) { Balances::Rebuild.customers! }).to eq(0)
  end

  it "credits the order's customer when nothing is on anyone's account (a cash sale taken back as credit)" do
    o = order!(1)
    pay!(o, [ { method_code: "cash", amount_minor: share, tendered_minor: share } ])
    refund!(o, share)
    expect(response).to have_http_status(:created), response.body
    expect(json[:refund][:customer_id]).to eq(host.id)
    expect(balances).to eq([ -share, 0, 0 ])
  end

  it "refuses to credit the walk-in customer" do
    walk_in = within(biz) { Customer.walk_in }
    o = order!(1, customer_id: walk_in.id)
    pay!(o, [ { method_code: "cash", amount_minor: share, tendered_minor: share } ])
    refund!(o, share)
    expect(response).to have_http_status(:conflict)
    expect(json[:error][:code]).to eq("refund.customer")
    expect(within(biz) { walk_in.reload.balance_minor }).to eq(0)
    refund!(o, share, method: "cash")
    expect(response).to have_http_status(:created), response.body
  end
end
