require "rails_helper"

# Khata audit of 30 Dec 2026, findings 06 to 10 (01 and 05 are in khata_payment_reference_spec).
RSpec.describe "Khata audit of 30 Dec 2026", type: :request do
  let!(:owner) { signup_business }
  let(:biz) { owner.business }
  let(:branch) { within(biz) { Branch.first } }
  let!(:m) { build_menu!(biz) } # Chai Rs 80, 16% on top: Rs 92.80 a cup
  let(:headers) { auth_headers(owner) }
  let(:cup) { 9_280 }
  let(:today) { within(biz) { branch.business_day_for(Time.current) } }
  let(:host) { person("Host Ali", 1) }
  let(:bilal) { person("Bilal Ahmed", 2) }
  let(:hamza) { person("Hamza Khan", 3) }

  before { within(biz) { PaymentMethod.seed_defaults!(biz) unless PaymentMethod.exists? } }

  def person(name, n) = within(biz) { Customer.create!(name: name, phone: "+92300200000#{n}", credit_limit_minor: 10_000_000) }

  def order!(cups, customer: host)
    api_post "/api/v1/orders", { order_type: "dine_in", customer_id: customer.id, lines: [ { product_id: m[:chai].id, quantity: cups } ], place: true }, headers: headers
    expect(response).to have_http_status(:created), response.body
    json
  end

  def pay!(order, lines)
    api_post "/api/v1/orders/#{order[:id]}/payments", { payments: lines }, headers: headers
    expect(response).to have_http_status(:created), response.body
  end

  def refund!(order, amount, method, **body)
    api_post "/api/v1/orders/#{order[:id]}/refunds", { amount_minor: amount, method_code: method, reason: "Returned" }.merge(body), headers: headers
    expect(response).to have_http_status(:created), response.body
  end

  def split_three_ways!
    o = order!(3)
    pay!(o, [ { method_code: "khata", amount_minor: cup, customer_id: host.id }, { method_code: "khata", amount_minor: cup, customer_id: bilal.id },
              { method_code: "cash", amount_minor: cup, tendered_minor: cup, customer_id: hamza.id } ])
    o
  end

  def spend = within(biz) { [ host, bilal, hamza ].map { |c| c.reload; [ c.orders_count, c.net_spent_minor ] } }

  describe "a split bill's spend, orders and points (09)" do
    it "gives each payer one order and their own part" do
      split_three_ways!
      expect(spend).to eq([ [ 1, cup ], [ 1, cup ], [ 1, cup ] ])
    end

    it "leaves an ordinary order as its customer's whole total" do
      pay!(order!(2), [ { method_code: "cash", amount_minor: 2 * cup, tendered_minor: 2 * cup } ])
      expect(spend.first).to eq([ 1, 2 * cup ])
    end

    it "takes a refund off the person it goes back to, and a full refund leaves nobody with spend" do
      o = split_three_ways!
      refund!(o, cup, "khata", customer_id: bilal.id)
      expect(spend.map(&:last)).to eq([ cup, 0, cup ])
      refund!(o, cup, "cash")
      expect(spend.map(&:last)).to eq([ cup, 0, 0 ])
      refund!(o, cup, "khata", customer_id: host.id)
      expect(spend.map(&:last)).to eq([ 0, 0, 0 ])
    end

    it "gives points on each person's own part" do
      within(biz) { biz.update!(settings: biz.settings.merge("loyalty_enabled" => true, "loyalty_rupees_per_point" => 10)) }
      split_three_ways!
      expect(within(biz) { [ host, bilal, hamza ].map { |c| c.reload.loyalty_points } }).to eq([ 9, 9, 9 ])
    end

    it "puts old split orders right once, and a second run finds nothing" do
      split_three_ways!
      within(biz) do
        host.reload.update_columns(orders_count: 1, net_spent_minor: 3 * cup)
        [ bilal, hamza ].each { |c| c.reload.update_columns(orders_count: 0, net_spent_minor: 0) }
      end
      quiet = StringIO.new
      expect(Orders::PayerShares.repair!(dry_run: true, out: quiet)).to eq(3)
      expect(spend).to eq([ [ 1, 3 * cup ], [ 0, 0 ], [ 0, 0 ] ])
      expect(Orders::PayerShares.repair!(dry_run: false, out: quiet)).to eq(3)
      expect(spend).to eq([ [ 1, cup ], [ 1, cup ], [ 1, cup ] ])
      expect(Orders::PayerShares.repair!(dry_run: false, out: quiet)).to eq(0)
    end
  end

  describe "the age of a debt after a refund (10)" do
    let(:rows) do
      [ { date: today - 100, amount_minor: 50_000, kind: "charge", order_id: "a" }, { date: today, amount_minor: 30_000, kind: "charge", order_id: "b" } ]
    end

    it "takes the refund off its own order, so the old debt stays old" do
      aged = Customers::Ledger.age_rows(rows + [ { date: today, amount_minor: -30_000, kind: "refund", order_id: "b" } ], today)
      expect(aged).to include("over_90" => 50_000, "current" => 0, "total" => 50_000)
    end

    it "uses what is left of a refund, when its order was already paid, for the oldest debt" do
      aged = Customers::Ledger.age_rows(rows + [ { date: today, amount_minor: -80_000, kind: "payment" }, { date: today, amount_minor: -30_000, kind: "refund", order_id: "b" },
                                                 { date: today - 40, amount_minor: 45_000, kind: "charge", order_id: "c" } ].sort_by { |e| e[:date] }, today)
      expect(aged["total"]).to eq(15_000)
    end
  end

  it "shows debt, advances and the net of the two (08)" do
    within(biz) { host.update!(balance_minor: 100_000); bilal.update!(balance_minor: -30_000) }
    s = within(biz) { Customers::Ledger.summary }
    expect(s).to include(total_outstanding_minor: 100_000, total_advances_minor: 30_000, net_receivable_minor: 70_000, customers_in_advance: 1)
  end

  describe "an old bill (06)" do
    def message(closing, now) = Customers::BillPdf.pay_message(closing_balance_minor: closing, balance_now_minor: now, due_on: nil, customer: { khata_no: 7 })

    it "asks for today's debt and says when it has been settled" do
      expect(message(50_000, 50_000)).to start_with("Please pay Rs 500.00")
      expect(message(50_000, 0)).to include("Nothing is due today", "settled")
      expect(message(50_000, 20_000)).to include("balance today is Rs 200.00", "Please pay Rs 200.00")
      expect(message(50_000, -10_000)).to include("Rs 100.00 in advance")
    end

    it "carries today's balance beside its own closing balance" do
      within(biz) { host.update!(balance_minor: 12_300) }
      bill = within(biz) { Customers::Bill.build(host, from: today - 60, to: today - 31) }
      expect(bill).to include(closing_balance_minor: 0, balance_now_minor: 12_300)
    end
  end

  describe "an old balance in the books (07)" do
    let(:old_day) { today - 20 }

    def opening! = within(biz) { Customers::Accounts.adjust!(host, kind: "opening", amount_minor: 250_000, reason: "Paper register", actor: owner, branch: branch, effective_on: old_day) }
    def voucher(adj) = within(biz) { JournalEntry.find_by!(ref_table: "customer_adjustments", ref_id: adj.id) }

    it "is dated the day it is a balance of" do
      expect(voucher(opening!).business_day).to eq(old_day)
    end

    it "is dated today, with a note, when that day is closed" do
      allow(DayClose).to receive(:locked?).and_wrap_original { |real, id, day| day == old_day || real.call(id, day) }
      v = voucher(opening!)
      expect(v.business_day).to eq(today)
      expect(v.description).to include("a closed day, so entered today")
    end
  end
end
