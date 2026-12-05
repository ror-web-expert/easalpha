require "rails_helper"

# Report review of 5 Dec 2026: figures on one page that did not add up or disagreed with the Sales report. Each
# example is one finding: the Grand Report's shares and Unpaid, its two Discounts figures, the Customers and Discounts
# reports' silent limits, the Foodpanda report's refunds, scheduled reports, loyalty and voucher days, the dashboard's
# expenses, quantities in mixed units, the branch of waste and tills, the low-stock rule, and what counts as an order.
RSpec.describe "Report consistency", type: :request do
  let!(:owner) { signup_business }
  let(:biz) { owner.business }
  let(:branch) { within(biz) { Branch.first } }
  let!(:m) { build_menu!(biz) }
  let(:day) { today_for(biz) }

  before do
    within(biz) do
      PaymentMethod.seed_defaults!(biz) unless PaymentMethod.exists?
      Unit.seed_defaults!
      ExpenseCategory.seed_defaults!
    end
  end

  def h = auth_headers(owner)

  def order!(lines, **extra)
    api_post "/api/v1/orders", { order_type: "walk_in", lines: lines, place: true }.merge(extra), headers: h
    expect(response).to have_http_status(:created), response.body
    json
  end

  def pay!(o, payments = [ { method_code: "cash", amount_minor: o[:total_minor] } ])
    api_post "/api/v1/orders/#{o[:id]}/payments", { payments: payments }, headers: h
    expect(response).to have_http_status(:created), response.body
    json[:order]
  end

  def refund!(o, amount)
    api_post "/api/v1/orders/#{o[:id]}/refunds", { amount_minor: amount, method_code: "cash", reason: "cold" }, headers: h
    expect(response).to have_http_status(:created), response.body
  end

  def complete!(o)
    api_post "/api/v1/orders/#{o[:id]}/complete", {}, headers: h
    expect(response).to have_http_status(:ok), response.body
  end

  def discount!(o, value)
    api_post "/api/v1/orders/#{o[:id]}/discounts", { kind: "fixed", value: value, reason: "Regular" }, headers: h
    expect(response).to have_http_status(:created).or(have_http_status(:ok)), response.body
  end

  def burger = { product_id: m[:burger].id }

  it "gives each payment method's share of the money collected (adding to 100) and Unpaid's share on the one amount it shows" do
    paid = order!([ burger ])
    half = paid[:total_minor] / 2
    pay!(paid, [ { method_code: "cash", amount_minor: half }, { method_code: "card", amount_minor: paid[:total_minor] - half, reference: "4242" } ])
    within(biz) { Setting.write!(biz, { "pos.order_behavior.direct_unpaid_orders" => true }) }
    order!([ burger ]) # placed, not paid
    complete!(order!([ { product_id: m[:chai].id } ])) # completed unpaid
    g = within(biz) { Reports::Catalogue.grand(branch: branch, from: day, to: day) }
    expect(g[:methods].sum { |r| r[:share_percent] }).to be_within(0.1).of(100)
    expect(g[:methods_total_minor]).to eq(g[:collected_minor])
    expect(g[:unpaid][:count]).to eq(2)
    expect(g[:unpaid][:share_percent]).to eq((g[:unpaid][:amount_minor] * 100.0 / g[:sales_minor]).round(1))
  end

  it "splits the discounts into those given on orders and the products' own, adding to the overview's Discounts, and says how many rows it lists" do
    within(biz) { m[:chai].update!(discount_type: "percent", discount_value: 10) }
    a = order!([ burger, { product_id: m[:chai].id } ])
    discount!(a, 50)
    pay!(Order.unscoped.find(a[:id]).then { |o| { id: o.id, total_minor: o.total_minor } })
    b = order!([ burger ])
    discount!(b, 20)
    pay!(Order.unscoped.find(b[:id]).then { |o| { id: o.id, total_minor: o.total_minor } })
    stub_const("Reports::Sales::ROW_LIMIT", 1)
    within(biz) do
      sales = Reports::Sales.new(branch: branch, from: day, to: day)
      d = sales.discounts
      expect(d[:count]).to eq(2)
      expect(d[:amount_minor]).to eq(7_000)
      expect(d[:product_discount_minor]).to eq(800) # 10% of Chai's Rs 80
      expect(d[:total_minor]).to eq(sales.overview[:discount_minor])
      expect(d[:total_minor]).to eq(d[:amount_minor] + d[:product_discount_minor])
      expect(d[:rows].size).to eq(1)
      expect(d[:rows_shown]).to eq(1)
    end
  end

  it "lists every customer who bought in the period, not the top 50" do
    3.times do |i|
      c = within(biz) { Customer.create!(name: "Guest #{i}", phone: "+92300000000#{i}") }
      o = order!([ burger ], customer_id: c.id)
      pay!(o)
    end
    within(biz) do
      sales = Reports::Sales.new(branch: branch, from: day, to: day)
      expect(sales.customers.size).to eq(3)
      expect(sales.customers(limit: 2).size).to eq(2)
    end
    get "/api/v1/reports/customers", headers: h
    expect(json[:data].size).to eq(3)
  end

  it "takes a refunded Foodpanda order off its sales by the Sales report's rule, keeping the commission it was charged" do
    o = order!([ burger ])
    pay!(o)
    within(biz) { Order.find(o[:id]).update_columns(source: "foodpanda", aggregator_commission_minor: 15_000) }
    refund!(o, o[:total_minor])
    r = within(biz) { Aggregators::Foodpanda.report(branch: branch, from: day, to: day) }
    expect(r[:sales_minor]).to eq(within(biz) { Reports::Revenue.period(branch: branch, from: day, to: day, source: "foodpanda").revenue_minor })
    expect(r[:sales_minor]).to eq(0)
    expect(r[:refunds_minor]).to eq(o[:total_minor])
    expect(r[:commission_minor]).to eq(15_000)
    expect(r[:net_minor]).to eq(-15_000)
    expect(r[:by_day].values.sum).to eq(0)
  end

  describe "scheduled reports" do
    let(:schedule) { within(biz) { ReportSchedule.create!(name: "Daily", kind: "daily_summary", cadence: "daily", channel: "email", hour: 3, recipients: [ "owner@example.com" ]) } }

    it "reports the business day that just ended in Pakistan, not the server's UTC date" do
      # 03:00 on 6 Dec in Karachi is 22:00 on 5 Dec UTC: the day that ended is 5 Dec.
      travel_to(Time.utc(2026, 12, 5, 22, 0)) do
        expect(within(biz) { Reports::Scheduled.as_of_for(schedule) }).to eq(Date.new(2026, 12, 6))
        expect(within(biz) { Reports::Scheduled.text_for(schedule) }).to include("(2026-12-05)")
      end
    end

    it "calls revenue sales with what it includes, and keeps the minus sign of a negative amount" do
      text = within(biz) { Reports::Scheduled.text_for(schedule, as_of: day + 1) }
      expect(text).not_to include("net sales")
      expect(text).to include("sales Rs 0 (incl. tax, service and tips, after refunds)")
      expect(Reports::Scheduled.fmt(-1_234_500)).to eq("-12,345")
      expect(Reports::Scheduled.fmt(1_234_500)).to eq("12,345")
      expect(Reports::Scheduled.fmt(nil)).to eq("0")
    end
  end

  it "counts loyalty points and vouchers on the branch's business day, and prices the points redeemed in the same movements" do
    # 21:30 UTC on 4 Dec is 02:30 on 5 Dec in Karachi: business day 5 Dec (its UTC date is the 4th).
    at = Time.utc(2026, 12, 4, 21, 30)
    target = Date.new(2026, 12, 5)
    within(biz) do
      c = Customer.create!(name: "Ayesha", phone: "+923001112222")
      LoyaltyTransaction.create!(customer: c, points: 40, balance_after: 40, kind: "earn", occurred_at: at)
      LoyaltyTransaction.create!(customer: c, points: 7, balance_after: 47, kind: "earn", occurred_at: Time.utc(2026, 12, 4, 20, 0)) # 01:00 on the 5th: business day 4 Dec
      batch = VoucherBatch.create!(name: "Eid", kind: "personal", value_kind: "fixed", value: 100)
      Voucher.create!(voucher_batch: batch, code: "EID1", status: "issued", created_at: at)
      lp = Reports::Catalogue.loyalty_points(branch: branch, from: target, to: target)
      expect(lp[:issued]).to eq(40)
      expect(lp[:by_day]).to eq([ { date: target, issued: 40, redeemed: 0, adjusted: 0 } ])
      expect(lp[:redeemed_value_minor]).to eq(0)
      v = Marketing::Vouchers.report(branch: branch, from: target, to: target)
      expect(v[:rows].find { |r| r[:batch][:id] == batch.id }[:issued_in_period]).to eq(1)
      expect(Marketing::Vouchers.report(branch: branch, from: target - 1, to: target - 1)[:totals][:issued]).to eq(0)
    end
  end

  it "prices the points redeemed in the period whichever branch the order was in, as the points themselves are counted" do
    o = order!([ burger ])
    within(biz) do
      c = Customer.create!(name: "Bilal", phone: "+923003334444")
      north = Branch.create!(name: "North", code: "NTH")
      Order.find(o[:id]).update_columns(branch_id: north.id, customer_id: c.id)
      DiscountApplied.create!(order_id: o[:id], kind: "loyalty", value: 30, amount_minor: 3_000, reason: "30 loyalty points")
      LoyaltyTransaction.create!(customer: c, order_id: o[:id], points: -30, balance_after: 0, kind: "redeem", occurred_at: Time.current)
      lp = Reports::Catalogue.loyalty_points(branch: branch, from: day, to: day)
      expect(lp[:redeemed]).to eq(30)
      expect(lp[:redeemed_value_minor]).to eq(3_000)
    end
  end

  it "ends a business day at 02:01 in the branch's zone however the branch was loaded (the end moved to 07:01 when first read in that zone)" do
    within(biz) do
      fresh = Branch.find(branch.id)
      expect(Time.use_zone("Asia/Karachi") { fresh.business_day_end_at(Date.new(2026, 12, 5)) }).to eq(Time.utc(2026, 12, 5, 21, 1))
      expect(fresh.business_day_for(Time.utc(2026, 12, 5, 21, 0))).to eq(Date.new(2026, 12, 5))
      expect(fresh.business_day_for(Time.utc(2026, 12, 5, 21, 2))).to eq(Date.new(2026, 12, 6))
    end
  end

  it "dates the dashboard's expenses card by the day spent, as its chart and the Expenses report do" do
    within(biz) do
      cat = ExpenseCategory.find_by!(name: "Utilities")
      Expense.create!(branch: branch, category: cat, number: 1, amount_minor: 5_000, spent_on: day - 1, business_day: day, source: "admin")
      cards = Reports::Dashboard.spec(branch, period: "today")
      expect(cards[:cards][:expenses_minor]).to eq(0)
      expect(cards[:charts][:expenses_by_category]).to eq([])
      y = Reports::Dashboard.spec(branch, period: "yesterday")
      expect(y[:cards][:expenses_minor]).to eq(5_000)
      expect(y[:cards][:expenses_minor]).to eq(Reports::Expenses.summary(branch: branch, from: day - 1, to: day - 1)[:total_minor])
    end
  end

  it "never adds kilograms to pieces in quantities sold" do
    meat = within(biz) { Product.create!(category: m[:burger].category, name: "Mutton Karahi", base_price_minor: 300_000, sold_by_weight: true, weight_unit: "kg") }
    pay!(order!([ burger, { product_id: meat.id, quantity: 1.5 } ]))
    within(biz) do
      sales = Reports::Sales.new(branch: branch, from: day, to: day)
      mains = sales.categories.find { |r| r[:name] == "Mains" }
      expect(mains[:quantities]).to eq("pcs" => 1.0, "kg" => 1.5)
      expect(mains[:quantity]).to be_nil
      expect(sales.items.find { |r| r[:name] == "Mutton Karahi" }).to include(unit: "kg", quantity: 1.5)
      expect(sales.items.find { |r| r[:name] == "Zinger Burger" }).to include(unit: "pcs", quantity: 1.0)
    end
  end

  describe "one branch's own figures" do
    let(:north) { within(biz) { Branch.create!(name: "North", code: "NTH") } }
    let(:north_section) { within(biz) { StockSection.create!(branch: north, name: "North store", slug: "north-store") } }
    let(:item) { within(biz) { StockItem.create!(name: "Bun", base_unit: Unit.find_by!(code: "pcs"), minimum_qty: 5) } }

    it "lists only the branch's own waste and adjustments" do
      within(biz) do
        here = StockSection.default_for(branch)
        StockLedgerEntry.create!(branch: branch, stock_section: here, stock_item: item, business_day: day, kind: "waste", quantity: -2, before_qty: 10, after_qty: 8, value_minor: -4_000, occurred_at: Time.current)
        StockLedgerEntry.create!(branch: north, stock_section: north_section, stock_item: item, business_day: day, kind: "waste", quantity: -3, before_qty: 10, after_qty: 7, value_minor: -6_000, occurred_at: Time.current)
        r = Reports::Stock.waste(branch: branch, from: day, to: day)
        expect(r[:total_value_minor]).to eq(-4_000)
        expect(r[:entries].size).to eq(1)
      end
    end

    it "sums only the branch's own tills in In tills now" do
      within(biz) do
        PaymentAccount.create!(name: "Drawer: owner", kind: "drawer", cashier_membership_id: owner.id, branch_id: branch.id, current_balance_minor: 10_000)
        PaymentAccount.create!(name: "Drawer: owner (North)", kind: "drawer", cashier_membership_id: owner.id, branch_id: north.id, current_balance_minor: 70_000)
        expect(Reports::CashierTill.run(branch: branch, from: day, to: day)[:totals][:in_tills_now_minor]).to eq(10_000)
      end
    end

    it "counts an item below its minimum only when the branch holds less than it, on the dashboard and the pill alike" do
      within(biz) do
        StockLevel.create!(stock_section: StockSection.default_for(branch), stock_item: item, quantity: 5)
        StockLevel.create!(stock_section: north_section, stock_item: item, quantity: 0)
        expect(Reports::Stock.below_minimum_count(branch)).to eq(0) # exactly the minimum is not below it
        expect(Reports::Stock.below_minimum_count(north)).to eq(1)
        expect(Reports::Dashboard.pills(branch)[:low_stock_items]).to eq(0)
        expect(Reports::Dashboard.build(branch)[:stock][:below_minimum_items]).to eq(0)
        StockLevel.find_by(stock_section: StockSection.default_for(branch)).update_columns(quantity: 4)
        expect(Reports::Dashboard.pills(branch)[:low_stock_items]).to eq(1)
        expect(Reports::Dashboard.build(branch)[:stock][:below_minimum_items]).to eq(1)
      end
    end
  end

  it "counts orders as the Sales report does: no staff meals in Operations, no refunded orders among the dashboard's cancelled" do
    pay!(order!([ burger ]))
    complete!(order!([ burger ], is_staff_meal: true, staff_meal_reason: "Kitchen lunch"))
    refunded = order!([ { product_id: m[:chai].id } ])
    pay!(refunded)
    refund!(refunded, refunded[:total_minor])
    within(biz) do
      sold = Reports::Sales.new(branch: branch, from: day, to: day).overview[:orders]
      expect(sold).to eq(2)
      expect(Reports::Catalogue.operations(branch: branch, from: day, to: day)[:orders]).to eq(sold)
      expect(Reports::Dashboard.spec(branch, period: "today")[:cards][:cancelled_orders]).to eq(0)
    end
  end
end
