require "rails_helper"

# 29 Dec 2026 review: the Combined Ledger's "Ledger minus Orders" took the ledger's side from the filtered register
# and the POS side from the whole range, so picking an account, a cashier, a type or a search turned a day whose
# books agree into "Should be zero". The comparison is of the range; the filters only narrow the register.
RSpec.describe "Combined Ledger: Ledger minus Orders under a filter", type: :request do
  let!(:owner) { signup_business }
  let(:biz) { owner.business }
  let(:headers) { auth_headers(owner) }
  let(:m) { build_menu!(biz) }
  let(:day) { today_for(biz) }

  before { within(biz) { PaymentMethod.seed_defaults!(biz) unless PaymentMethod.exists? } }

  def sell!(product, method:)
    api_post "/api/v1/orders", { order_type: "takeaway", lines: [ { product_id: product.id } ], place: true }, headers: headers
    expect(response).to have_http_status(:created), response.body
    o = json
    api_post "/api/v1/orders/#{o[:id]}/payments", { payments: [ { method_code: method, amount_minor: o[:total_minor], reference: method == "card" ? "POS-1" : nil } ] }, headers: headers
    expect(response).to have_http_status(:created), response.body
    o
  end

  def totals(query = "")
    get "/api/v1/finance/account_ledger?from=#{day}&to=#{day}#{query}", headers: headers
    expect(response).to have_http_status(:ok), response.body
    json[:totals]
  end

  it "stays zero for a day whose books agree, whichever filter narrows the register" do
    sell!(m[:burger], method: "cash") # Rs 522
    sell!(m[:chai], method: "card")   # Rs 92.80
    card = within(biz) { PaymentMethod.find_by!(code: "card").payment_account }

    expect(totals).to include(order_payments_minor: 61_480, paid_orders_minor: 61_480, ledger_minus_orders_minor: 0)
    # The register and its own cards follow the filter; the comparison does not.
    expect(totals("&account_id=#{card.id}")).to include(order_payments_minor: 9_280, total_in_minor: 9_280, paid_orders_minor: 61_480, ledger_minus_orders_minor: 0)
    expect(totals("&kind=expense")).to include(order_payments_minor: 0, entries: 0, ledger_minus_orders_minor: 0)
    expect(totals("&q=zzz")).to include(order_payments_minor: 0, ledger_minus_orders_minor: 0)
    expect(totals("&cashier_id=#{SecureRandom.uuid}")).to include(order_payments_minor: 0, ledger_minus_orders_minor: 0)
  end

  it "still shows a real difference of the range under a filter" do
    sell!(m[:burger], method: "cash")
    sell!(m[:chai], method: "card")
    card = within(biz) { PaymentMethod.find_by!(code: "card").payment_account }
    within(biz) { AccountEntry.where(kind: "order_payment", payment_account_id: card.id).delete_all } # the card sale was never posted

    expect(totals[:ledger_minus_orders_minor]).to eq(-9_280)
    expect(totals("&kind=expense")[:ledger_minus_orders_minor]).to eq(-9_280)
  end
end
