require "rails_helper"

# Review of 29 Dec 2026 (ledger-server-2). A part refund on a completed order corrects the sale: the order keeps
# reading paid in full (paid_minor is left alone), while the money it holds is what was paid less the refund. Reopened
# with the refunded line taken off, the order was measured by paid_minor: complete answered order.overpaid and asked
# for the same money a second time, and only that second refund let it complete. The excess is what the order holds
# above its total (docs/FLOWS.md 14: no unexplained money in the takings).
RSpec.describe "A reopened order whose refunded line is taken off", type: :request do
  let!(:owner) { signup_business }
  let(:biz) { owner.business }
  let!(:m) { build_menu!(biz) } # Zinger Burger Rs 522 and Chai Rs 92.80 with tax
  let(:headers) { auth_headers(owner) }
  let(:ali) { within(biz) { Customer.create!(name: "Ali Raza", phone: "+923001000001", credit_limit_minor: 1_000_000) } }

  before { within(biz) { PaymentMethod.seed_defaults!(biz) unless PaymentMethod.exists? } }

  # Burger and chai paid in full and completed, `back` of it refunded, then reopened and the chai taken off.
  def corrected!(method:, back:, customer_id: nil)
    api_post "/api/v1/orders", { order_type: "takeaway", customer_id: customer_id, lines: [ { product_id: m[:burger].id, quantity: 1 }, { product_id: m[:chai].id, quantity: 1 } ], place: true }, headers: headers
    expect(response).to have_http_status(:created), response.body
    o = json
    api_post "/api/v1/orders/#{o[:id]}/payments", { payments: [ { method_code: method, amount_minor: o[:total_minor] } ] }, headers: headers
    expect(response).to have_http_status(:created), response.body
    api_post "/api/v1/orders/#{o[:id]}/refunds", { amount_minor: back, method_code: method, reason: "Cold chai" }, headers: headers
    expect(response).to have_http_status(:created), response.body
    expect(json[:order]).to include(paid_minor: 61_480, payment_status: "paid")
    api_post "/api/v1/orders/#{o[:id]}/reopen", {}, headers: headers
    expect(response).to have_http_status(:ok), response.body
    burger = json[:items].find { |i| i[:name] == "Zinger Burger" }
    api_patch "/api/v1/orders/#{o[:id]}", { lines: [ { id: burger[:id], product_id: m[:burger].id, quantity: 1 } ] }, headers: headers
    expect(response).to have_http_status(:ok), response.body
    json
  end

  def held(order) = within(biz) { Payments::Refunder.held_minor(Order.find(order[:id])) }

  it "completes without asking for the chai's money again (khata)" do
    o = corrected!(method: "khata", back: 9_280, customer_id: ali.id)
    expect(o).to include(total_minor: 52_200, paid_minor: 61_480, settled_refunds_minor: 9_280)
    expect(held(o)).to eq(52_200)

    # Nothing is above the total, so nothing more may go back while it is open.
    api_post "/api/v1/orders/#{o[:id]}/refunds", { amount_minor: 9_280, method_code: "khata", reason: "Chai taken off" }, headers: headers
    expect(response).to have_http_status(:conflict)
    expect(json[:error][:code]).to eq("refund.order_open")

    api_post "/api/v1/orders/#{o[:id]}/complete", {}, headers: headers
    expect(response).to have_http_status(:ok), response.body
    expect(json).to include(status: "closed", payment_status: "paid", total_minor: 52_200)
    expect(held(o)).to eq(52_200)
    expect(within(biz) { ali.reload.balance_minor }).to eq(52_200) # Ali owes the burger, no less
  end

  it "asks only for what the order still holds above its total (cash, a smaller refund before)" do
    o = corrected!(method: "cash", back: 5_000) # Rs 50 back for the cold chai, then the chai comes off: Rs 42.80 more is due back
    expect(held(o)).to eq(56_480)
    api_post "/api/v1/orders/#{o[:id]}/complete", {}, headers: headers
    expect(response).to have_http_status(:conflict)
    expect(json[:error]).to include(code: "order.overpaid")
    expect(json[:error][:details]).to include(refund_minor: 4_280, total_minor: 52_200)
    expect(json[:error][:message]).to include("Refund Rs 42.8 ")

    api_post "/api/v1/orders/#{o[:id]}/refunds", { amount_minor: 4_281, method_code: "cash", reason: "Chai taken off" }, headers: headers
    expect(json[:error][:code]).to eq("refund.order_open")
    api_post "/api/v1/orders/#{o[:id]}/refunds", { amount_minor: 4_280, method_code: "cash", reason: "Chai taken off" }, headers: headers
    expect(response).to have_http_status(:created), response.body
    api_post "/api/v1/orders/#{o[:id]}/complete", {}, headers: headers
    expect(response).to have_http_status(:ok), response.body
    expect(json[:status]).to eq("closed")
    expect(held(o)).to eq(52_200)
  end

  it "completes it with Mark All Completed too" do
    o = corrected!(method: "cash", back: 9_280)
    api_post "/api/v1/orders/bulk_complete", {}, headers: headers
    expect(response).to have_http_status(:ok), response.body
    expect(json).to include(completed: 1, skipped_overpaid: 0)
    expect(within(biz) { Order.find(o[:id]).status }).to eq("closed")
  end
end
