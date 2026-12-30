require "rails_helper"

# The issues found by testing the live Demo Cafe on 30 Dec 2026.
RSpec.describe "Live test of 30 Dec 2026", type: :request do
  let!(:owner) { signup_business }
  let(:biz) { owner.business }
  let(:headers) { auth_headers(owner) }
  let(:branch) { within(biz) { Branch.first } }
  let!(:m) { build_menu!(biz) } # burger Rs 450 and chai Rs 80, 16% tax added on
  let(:day) { today_for(biz) }

  before do
    within(biz) do
      PaymentMethod.seed_defaults!(biz) unless PaymentMethod.exists?
      Unit.seed_defaults!
      ExpenseCategory.seed_defaults!
    end
  end

  def ok!
    raise "#{request.method} #{request.path} -> #{response.status} #{response.body[0, 300]}" unless [ 200, 201 ].include?(response.status)
    json
  end

  def order!(lines, type: "walk_in")
    api_post "/api/v1/orders", { order_type: type, lines: lines, place: true }, headers: headers
    ok!
  end

  def pay!(o, amount = o[:total_minor])
    api_post "/api/v1/orders/#{o[:id]}/payments", { payments: [ { method_code: "cash", amount_minor: amount } ] }, headers: headers
    ok!
  end

  def refund!(o, amount, **extra)
    api_post "/api/v1/orders/#{o[:id]}/refunds", { amount_minor: amount, method_code: "cash", reason: "cold food" }.merge(extra), headers: headers
    ok!
  end

  def burger(q = 1) = { product_id: m[:burger].id, quantity: q }
  def chai(q = 1) = { product_id: m[:chai].id, quantity: q }
  def report(path, from = day, to = day) = (get("/api/v1/#{path}", params: { from: from, to: to }, headers: headers); ok!)
  def pl(from, to = from) = within(biz) { Finance::ProfitLoss.run(branch: branch, from: from, to: to) }
  def held(code) = within(biz) { JournalLine.joins(:gl_account).where(gl_accounts: { code: code }).sum("debit_minor - credit_minor").to_i }

  # Burger with a recipe: one bun of Rs 100.
  def bun!
    pcs = within(biz) { Unit.find_by!(code: "pcs") }
    api_post "/api/v1/stock_items", { name: "Bun", base_unit_id: pcs.id }, headers: headers
    item = ok!
    section = within(biz) { StockSection.default_for(branch) }
    api_post "/api/v1/stock_documents", { kind: "receive", to_section_id: section.id, post: true, lines: [ { stock_item_id: item[:id], quantity: 100, unit_cost_minor: 10_000 } ] }, headers: headers
    ok!
    api_post "/api/v1/recipes", { product_id: m[:burger].id, name: "Burger", yield_qty: 1, lines: [ { stock_item_id: item[:id], quantity: 1, unit_id: pcs.id } ] }, headers: headers
    ok!
  end

  describe "an order paid on a later day" do
    let(:sale_day) { day - 1 }

    def late_order!(q = 2)
      o = order!([ burger(q) ])
      within(biz) { Order.find(o[:id]).update_columns(business_day: sale_day) }
      o
    end

    it "has its income, tax and cost on the day of the sale, and the money on the day it came" do
      bun!
      o = late_order!
      pay!(o)
      a, b = pl(sale_day), pl(day)
      expect(a[:revenue][:net_sales_minor]).to eq(90_000)
      expect(a[:operating][:other]).to be_empty
      expect(a[:net_profit_minor]).to eq(90_000 - 20_000)
      expect(b[:net_profit_minor]).to eq(0)
      expect(held("1110")).to eq(0)
      expect(held("2100")).to eq(-14_400)
      within(biz) { expect(Payment.find_by!(order_id: o[:id]).business_day).to eq(day) }
    end

    it "splits part payments and gives everything back on a refund" do
      o = late_order!
      pay!(o, 50_000)
      pay!(o, o[:total_minor] - 50_000)
      expect(pl(sale_day)[:net_profit_minor]).to eq(90_000)
      refund!(o, o[:total_minor])
      expect(pl(sale_day)[:net_profit_minor]).to eq(90_000)
      expect(pl(day)[:net_profit_minor]).to eq(-90_000)
      expect(%w[1110 2100 4000].map { |c| held(c) }).to eq([ 0, 0, 0 ])
    end

    it "is moved by the repair task when it was booked the old way, once, and not on a locked day" do
      o = late_order!
      allow(Finance::Journal).to receive(:late_sale_day).and_return(nil)
      pay!(o)
      expect(pl(day)[:net_profit_minor]).to eq(90_000)
      within(biz) do
        expect(Finance::Backfill.late_sales!(dry_run: true).size).to eq(2)
        expect(JournalEntry.where(business_day: sale_day, ref_table: "payments")).to be_empty
        allow(DayClose).to receive(:locked?).and_return(true)
        expect(Finance::Backfill.late_sales!(dry_run: false).first[:text]).to include("is locked")
        allow(DayClose).to receive(:locked?).and_call_original
        expect(Finance::Backfill.late_sales!(dry_run: false).size).to eq(2)
        expect(Finance::Backfill.late_sales!(dry_run: false)).to be_empty
      end
      expect(pl(sale_day)[:net_profit_minor]).to eq(90_000)
      expect(pl(day)[:net_profit_minor]).to eq(0)
      expect(held("1110")).to eq(0)
    end
  end

  it "lists refunded food on the waste report without counting its cost twice, and leaves out food put back" do
    bun!
    kept, back = order!([ burger(2) ]), order!([ burger ])
    [ kept, back ].each { |o| pay!(o) }
    refund!(kept, kept[:total_minor])
    refund!(back, back[:total_minor], restock: true)
    w = report("inventory_reports/waste")
    expect(w[:refunded_food].map { |r| [ r[:order_id], r[:value_minor], r[:reason] ] }).to eq([ [ kept[:id], 20_000, "cold food" ] ])
    expect(w[:refunded_food].first[:items].first).to include(name: "Bun", quantity: "2.0")
    expect(w[:cards]).to include(refunded_food_minor: 20_000, waste_value_minor: 0)
    expect(pl(day)).to include(cost_of_goods_minor: 20_000, net_profit_minor: -20_000)
  end

  it "counts a refunded order apart from the cancelled ones" do
    refunded, cancelled = order!([ chai ]), order!([ chai ])
    pay!(refunded)
    refund!(refunded, refunded[:total_minor])
    api_post "/api/v1/orders/#{cancelled[:id]}/void", { reason: "mistake" }, headers: headers
    ok!
    d = report("reports/arfapos/grand_detail")
    expect(d[:by_status].to_h { |r| [ r[:status], r[:orders] ] }).to include("cancelled" => 1, "refunded" => 1)
    expect(d[:order_breakdown][:cancelled][:count]).to eq(1)
  end

  it "takes a part refund off the product and category reports, shared over the order's lines" do
    o = order!([ burger(2), chai ])
    pay!(o)
    refund!(o, 30_000)
    items = report("reports/arfapos/products")[:products]
    expect(items.sum { |r| r[:revenue_minor] }).to eq(o[:total_minor] - 30_000)
    expect(items.sum { |r| r[:net_minor] }).to be_within(2).of(((o[:total_minor] - 30_000) / 1.16).round)
    expect(report("reports/arfapos/categories")[:cards][:revenue_minor]).to eq(o[:total_minor] - 30_000)
    expect(report("reports/items")[:data].sum { |r| r[:revenue_minor] }).to eq(o[:total_minor] - 30_000)
  end

  describe "an order taken offline" do
    let(:device) { within(biz) { Device.create!(branch: Branch.first, name: "Till", kind: "till", paired_at: Time.current, code: "T2") } }
    let(:cashier) { add_member!(biz, "cashier", pin: "1111") }
    let(:punched) { 40.minutes.ago.change(usec: 0) }

    def push!
      id = SecureRandom.uuid
      record = { type: "order", id: id, membership_id: cashier.id,
                 payload: { order_type: "takeaway", till_serial: "T2-001", client_created_at: punched.iso8601, status: "placed", lines: [ chai ],
                            payments: [ { id: SecureRandom.uuid, method_code: "cash", amount_minor: 9_300, tendered_minor: 9_300, client_created_at: (punched + 2.minutes).iso8601 } ] } }
      api_post "/api/v1/sync/push", { records: [ record ] }, headers: auth_headers(cashier, app: "pos", device: device)
      expect(json[:results].first).to include(status: "accepted")
      id
    end

    it "keeps the time it was punched and paid" do
      id = push!
      within(biz) { expect(Order.find(id)).to have_attributes(placed_at: punched, paid_at: punched + 2.minutes, status: "paid") }
    end

    it "is put right by the repair task when it carries the time it was sent" do
      id = push!
      within(biz) do
        Order.find(id).update_columns(placed_at: Time.current, paid_at: Time.current)
        expect(Orders::OfflineTimeRepair.run!(dry_run: true).size).to eq(1)
        Orders::OfflineTimeRepair.run!(dry_run: false)
        expect(Order.find(id)).to have_attributes(placed_at: punched, paid_at: punched + 2.minutes)
        expect(Orders::OfflineTimeRepair.run!(dry_run: false)).to be_empty
      end
    end
  end
end
