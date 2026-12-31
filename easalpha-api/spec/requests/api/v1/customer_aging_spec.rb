require "rails_helper"

# 29 Dec 2026 review of Customer AR Aging and the aging on a customer's ledger.
#   ledger-screens-3, ledger-server-3: an "As of" day in the past showed today's balances, with entries dated after
#     that day counted and a customer who has paid since left out.
#   ledger-screens-4, ledger-server-7: an entry made by mistake and reversed counted as money against the oldest debt,
#     so old debt read as current.
RSpec.describe "Customer AR Aging", type: :request do
  let!(:owner) { signup_business }
  let(:biz) { owner.business }
  let!(:m) { build_menu!(biz) }
  let(:headers) { auth_headers(owner) }
  let(:today) { today_for(biz) }

  before { within(biz) { PaymentMethod.seed_defaults!(biz) unless PaymentMethod.exists? } }

  def customer!(attrs = {})
    api_post "/api/v1/customers", { name: "Rao Bilal", phone: "03491234567" }.merge(attrs), headers: headers
    expect(response).to have_http_status(:created), response.body
    json
  end

  def adjust!(cust, amount, on = nil)
    api_post "/api/v1/customers/#{cust[:id]}/adjustments", { kind: "adjustment", amount_minor: amount, reason: "Mess fee", effective_on: on&.to_s }.compact, headers: headers
    expect(response).to have_http_status(:created), response.body
    json[:adjustment]
  end

  def reverse!(adj)
    api_post "/api/v1/customer_adjustments/#{adj[:id]}/reverse", { reason: "Entered on the wrong customer" }, headers: headers
    expect(response).to have_http_status(:created), response.body
  end

  def pay!(cust, amount, attrs = {})
    api_post "/api/v1/customers/#{cust[:id]}/payments", { amount_minor: amount, method_code: "cash" }.merge(attrs), headers: headers
    expect(response).to have_http_status(:created), response.body
  end

  def report(as_of = nil)
    get "/api/v1/customers/aging", params: { as_of: as_of&.to_s }.compact, headers: headers
    expect(response).to have_http_status(:ok), response.body
    json
  end

  def rows_of(answer) = answer[:rows].to_h { |r| [ r[:customer][:name], r[:aging] ] }

  def ledger(cust, params = {})
    get "/api/v1/customers/#{cust[:id]}/ledger", params: params, headers: headers
    expect(response).to have_http_status(:ok), response.body
    json
  end

  def buckets(current: 0, d31: 0, d61: 0, over: 0) = { current: current, "31_60": d31, "61_90": d61, over_90: over, total: current + d31 + d61 + over }

  describe "as of a day in the past" do
    it "shows what each customer owed on that day, aged to that day, and agrees with their ledger closing on it" do
      bilal = customer!
      adjust!(bilal, 100_000, today - 100) # Rs 1,000, 100 days ago
      adjust!(bilal, 50_000, today - 10)   # Rs 500, 10 days ago
      pay!(bilal, 30_000)                  # Rs 300 paid today
      sana = customer!(name: "Sana Khan", phone: "03005556677")
      adjust!(sana, 80_000, today - 100)
      pay!(sana, 80_000)                   # owed Rs 800 on that day, has paid everything since

      now = report(today)
      expect(rows_of(now)).to eq("Rao Bilal" => buckets(current: 50_000, over: 70_000))
      expect(now).to include(customers_with_due: 1)

      then_ = report(today - 40)
      expect(rows_of(then_)).to eq("Rao Bilal" => buckets(d31: 100_000), "Sana Khan" => buckets(d31: 80_000))
      expect(then_[:totals]).to eq(buckets(d31: 180_000))
      expect(then_).to include(customers_with_due: 2)
      expect(then_[:rows].map { |r| r[:customer][:name] }).to eq([ "Rao Bilal", "Sana Khan" ]) # the most owed first
      closing = [ bilal, sana ].map { |c| ledger(c, to: (today - 40).to_s)[:closing_balance_minor] }
      expect(closing).to eq([ 100_000, 80_000 ])
    end

    it "takes a payment dated back to before that day into account, and leaves out a customer who owed nothing yet" do
      bilal = customer!
      adjust!(bilal, 100_000, today - 100)
      pay!(bilal, 40_000, received_on: (today - 50).to_s)
      late = customer!(name: "Sana Khan", phone: "03005556677")
      adjust!(late, 20_000, today - 5)

      expect(rows_of(report(today - 40))).to eq("Rao Bilal" => buckets(d31: 60_000))
      expect(rows_of(report(today - 60))).to eq("Rao Bilal" => buckets(d31: 100_000)) # the payment had not come yet
      expect(report(today - 120)).to include(rows: [], customers_with_due: 0)
    end

    # Production reads as the easalpha_app role, which Row-Level Security binds to the business of the request.
    it "reads the same under the live server's database role, and never another business's customers" do
      bilal = customer!
      adjust!(bilal, 100_000, today - 100)
      pay!(bilal, 100_000)
      other = signup_business(name: "Lahore Tikka")
      within(other.business) { PaymentMethod.seed_defaults!(other.business) unless PaymentMethod.exists? }
      api_post "/api/v1/customers", { name: "Other Shop's Customer", phone: "03007778899" }, headers: auth_headers(other)
      api_post "/api/v1/customers/#{json[:id]}/adjustments", { kind: "adjustment", amount_minor: 70_000, reason: "Old", effective_on: (today - 90).to_s }, headers: auth_headers(other)
      expect(response).to have_http_status(:created), response.body

      business = biz
      day = today
      answer = as_app_role { Tenancy::Context.with(business) { Customers::Ledger.aging_report(as_of: day - 40, today: day) } }
      expect(answer[:rows].map { |r| [ r[:customer][:name], r[:aging]["total"] ] }).to eq([ [ "Rao Bilal", 100_000 ] ])
      expect(answer[:totals]["total"]).to eq(100_000)
    end

    it "gives Financial Reports for a past period the receivables of the period's last day" do
      bilal = customer!
      adjust!(bilal, 100_000, today - 100)
      pay!(bilal, 100_000)
      get "/api/v1/reports/arfapos/financial", params: { from: (today - 60).to_s, to: (today - 40).to_s }, headers: headers
      expect(response).to have_http_status(:ok), response.body
      expect(json[:aging]).to include(total: 100_000, "31_60": 100_000)
      expect(json[:receivables].map { |r| [ r[:customer], r[:owed_minor] ] }).to eq([ [ "Rao Bilal", 100_000 ] ])
    end

    # From the end of the business day (02:01) to 05:00 in Pakistan the business day is one ahead of the server's UTC
    # date. Financial Reports told a past day from today by the server's date, so in those hours a period that ended
    # yesterday was not "past" and showed today's balances, while Customer AR Aging for the same day was right.
    describe "in the hours when the business day is ahead of the server's calendar date" do
      around { |example| travel_to(Time.find_zone("Asia/Karachi").now.change(hour: 4, min: 30)) { example.run } }

      it "gives Financial Reports to yesterday what was owed yesterday, the same as Customer AR Aging and the ledger" do
        expect(today).to eq(Date.current + 1) # the hours this example is about
        bilal = customer!
        adjust!(bilal, 100_000, today - 100)
        pay!(bilal, 100_000) # paid today, after the period

        get "/api/v1/reports/arfapos/financial", params: { from: (today - 30).to_s, to: (today - 1).to_s }, headers: headers
        expect(response).to have_http_status(:ok), response.body
        expect(json[:aging]).to include(total: 100_000, over_90: 100_000)
        expect(json[:receivables].map { |r| [ r[:customer], r[:owed_minor] ] }).to eq([ [ "Rao Bilal", 100_000 ] ])
        expect(report(today - 1)[:totals]).to eq(buckets(over: 100_000))
        expect(ledger(bilal, to: (today - 1).to_s)[:closing_balance_minor]).to eq(100_000)

        get "/api/v1/reports/arfapos/financial", params: { from: (today - 30).to_s, to: today.to_s }, headers: headers
        expect(response).to have_http_status(:ok), response.body
        expect(json[:aging]).to include(total: 0) # a period that ends today reads today's balances, as before
        expect(json[:receivables]).to eq([])
      end
    end
  end

  describe "an entry made by mistake and reversed" do
    it "leaves old debt as old as it was: a wrong debit today, reversed" do
      bilal = customer!
      adjust!(bilal, 100_000, today - 100)
      expect(ledger(bilal)[:aging]).to eq(buckets(over: 100_000))
      reverse!(adjust!(bilal, 500_000))

      after = ledger(bilal)
      expect(after[:balance_minor]).to eq(100_000)
      expect(after[:aging]).to eq(buckets(over: 100_000))
      expect(rows_of(report)).to eq("Rao Bilal" => buckets(over: 100_000))
      expect(after[:entries].map { |e| e[:kind] }).to eq(%w[adjustment adjustment reversal]) # both stay on the ledger
    end

    it "leaves old debt as old as it was: a wrong credit dated five days ago, reversed" do
      bilal = customer!
      adjust!(bilal, 100_000, today - 100)
      reverse!(adjust!(bilal, -100_000, today - 5))
      expect(ledger(bilal)[:aging]).to eq(buckets(over: 100_000))
    end

    it "still counts, as of a day before the reversal was made, what the ledger held on that day" do
      bilal = customer!
      adjust!(bilal, 100_000, today - 100)
      wrong = adjust!(bilal, 50_000, today - 50)
      reverse!(wrong) # reversed today: on the day asked for it was still on the account
      expect(rows_of(report(today - 40))).to eq("Rao Bilal" => buckets(current: 50_000, d31: 100_000))
      expect(ledger(bilal, to: (today - 40).to_s)[:closing_balance_minor]).to eq(150_000)
      expect(rows_of(report)).to eq("Rao Bilal" => buckets(over: 100_000))
    end
  end

  describe "real credits" do
    it "settle the oldest debt first, except a sale refunded to the account, which takes itself off" do
      bilal = customer!
      adjust!(bilal, 100_000, today - 100)
      adjust!(bilal, 50_000, today - 40)
      pay!(bilal, 120_000)
      expect(ledger(bilal)[:aging]).to eq(buckets(d31: 30_000))

      api_post "/api/v1/orders", { order_type: "takeaway", customer_id: bilal[:id], lines: [ { product_id: m[:chai].id } ], place: true }, headers: headers
      order = json
      api_post "/api/v1/orders/#{order[:id]}/payments", { payments: [ { method_code: "khata", amount_minor: order[:total_minor] } ] }, headers: headers
      expect(response).to have_http_status(:created), response.body
      api_post "/api/v1/orders/#{order[:id]}/refunds", { amount_minor: order[:total_minor], method_code: "khata", reason: "Cold chai" }, headers: headers
      expect(response).to have_http_status(:created), response.body
      expect(ledger(bilal)[:aging]).to eq(buckets(d31: 30_000)) # the returned sale is gone; the old debt keeps its age (audit of 30 Dec 2026, finding 10)
    end
  end
end
