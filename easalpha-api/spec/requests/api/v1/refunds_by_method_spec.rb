require "rails_helper"

# 30 Dec 2026, the client's report: "refunds are not properly separated by payment method". Every table of money per
# payment method showed what the method took and nothing of what went back through it; the refunds were one figure
# for the period, or on no screen at all. Each table now carries the refunds beside what was taken, by the method
# the money went back through (Refund.by_method_code), so collected, refunded and net read per method everywhere.
RSpec.describe "Refunds per payment method in the reports", type: :request do
  let!(:owner) { signup_business }
  let(:biz) { owner.business }
  let!(:m) { build_menu!(biz) }
  let(:day) { today_for(biz) }
  let(:range) { "from=#{day}&to=#{day}" }

  before { within(biz) { PaymentMethod.seed_defaults!(biz) unless PaymentMethod.exists? } }

  def h = auth_headers(owner)

  def sale!(method)
    api_post "/api/v1/orders", { order_type: "walk_in", lines: [ { product_id: m[:burger].id } ], place: true }, headers: h
    expect(response).to have_http_status(:created), response.body
    order = json
    api_post "/api/v1/orders/#{order[:id]}/payments", { payments: [ { method_code: method, amount_minor: order[:total_minor], reference: method == "cash" ? nil : "TX-1" } ] }, headers: h
    expect(response).to have_http_status(:created), response.body
    json[:order]
  end

  def refund!(order, amount, method)
    api_post "/api/v1/orders/#{order[:id]}/refunds", { amount_minor: amount, method_code: method, reason: "cold food" }, headers: h
    expect(response).to have_http_status(:created), response.body
  end

  def read(path)
    get "/api/v1/#{path}", headers: h
    expect(response).to have_http_status(:ok), "#{path}: #{response.body}"
    json
  end

  it "shows what each method took, what went back through it and what it keeps" do
    api_post "/api/v1/shifts", { opening_cash_minor: 0 }, headers: h
    shift = json
    cash = sale!("cash")                      # Rs 522 in cash
    card = sale!("card")                      # Rs 522 by card
    total = cash[:total_minor]
    refund!(cash, 10_000, "cash")             # Rs 100 back in cash
    refund!(card, total, "card")              # the card sale back in full

    taken = { cash: total, card: total }
    back = { cash: 10_000, card: total }

    z = read("shifts/#{shift[:id]}/z_report")
    expect(z[:by_payment_method]).to eq(taken)
    expect(z[:refunds_by_payment_method]).to eq(back)
    expect(z[:payment_method_names].keys).to match_array(%i[cash card])

    expect(read("reports/overview?#{range}")[:refunds_by_payment_method]).to eq(back)
    expect(read("reports/arfapos/sales?#{range}")[:refunds_by_payment_method]).to eq(back)
    expect(read("reports/arfapos/financial?#{range}")[:refunds_by_payment_method]).to eq(back)
    expect(read("day_close")[:summary][:refunds_by_payment_method]).to eq(back)
    expect(read("shifts/my_till")[:refunds_by_method]).to eq(back)

    grand = read("reports/grand_spec?#{range}")
    expect(grand[:methods].to_h { |r| [ r[:method], r.slice(:amount_minor, :refunds_minor, :net_minor) ] }).to eq(
      "cash" => { amount_minor: total, refunds_minor: 10_000, net_minor: total - 10_000 }, "card" => { amount_minor: total, refunds_minor: total, net_minor: 0 }
    )
    expect(grand.slice(:collected_minor, :refunds_minor, :net_collected_minor)).to eq(collected_minor: 2 * total, refunds_minor: total + 10_000, net_collected_minor: total - 10_000)

    daily = read("reports/arfapos/grand_detail?#{range}")[:daily]
    expect(daily.map { |d| [ d[:methods], d[:refunds] ] }).to eq([ [ taken, back ] ])

    popup = read("reports/arfapos/calendar_day?day=#{day}")
    expect(popup[:methods].to_h { |r| [ r[:method], r[:refunds_minor] ] }).to eq("cash" => 10_000, "card" => total)

    till = read("reports/cashier_till?#{range}")
    expect(till[:rows].first.slice(:collected_by_method, :refunded_by_method, :refunded_minor)).to eq(collected_by_method: taken, refunded_by_method: back, refunded_minor: total + 10_000)
    expect(till[:totals][:refunded_minor]).to eq(total + 10_000)
  end

  it "lists each refund in the payments export, on the method it went back through, with a minus amount" do
    cash = sale!("cash")
    refund!(cash, 10_000, "cash")
    get "/api/v1/exports/payments?#{range}", headers: h
    expect(response).to have_http_status(:ok), response.body
    rows = CSV.parse(response.body.delete_prefix("\uFEFF"), headers: true)
    expect(rows.map { |r| [ r["kind"], r["method"], r["amount"].to_f ] }).to eq([ [ "payment", "cash", cash[:total_minor] / 100.0 ], [ "refund", "cash", -100.0 ] ])
    expect(rows.sum { |r| r["amount"].to_f }).to eq((cash[:total_minor] - 10_000) / 100.0)
  end

  it "gives a method that only gave money back in the period a row of its own" do
    cash = sale!("cash")
    within(biz) { Refund.delete_all }
    api_post "/api/v1/orders/#{cash[:id]}/refunds", { amount_minor: 5_000, method_code: "card", reason: "paid back to the card" }, headers: h
    expect(response).to have_http_status(:created), response.body
    grand = read("reports/grand_spec?#{range}")
    expect(grand[:methods].find { |r| r[:method] == "card" }).to include(count: 0, amount_minor: 0, refunds_minor: 5_000, net_minor: -5_000)
  end
end
