require "rails_helper"

# 29 Dec 2026 review (stock-server-5): a sale return (a refund, a void, a reopened order's corrected line) comes back
# at the cost its sale row went out at. With nothing of the item on hand, the weighted average takes the incoming
# cost outright, which is right for a receipt and wrong for a return: the cost of a sale made before the first
# receipt is 0, so the refund set the average to 0 and every later sale cost nothing until the next receipt.
RSpec.describe "Stock::Ledger average cost and a sale return with nothing on hand", type: :request do
  let!(:owner) { signup_business }
  let(:biz) { owner.business }
  let(:headers) { auth_headers(owner) }
  let(:branch) { within(biz) { Branch.first } }
  let!(:m) { build_menu!(biz, with_tax: false) }
  let!(:set) do
    within(biz) do
      PaymentMethod.seed_defaults!(biz) unless PaymentMethod.exists?
      Unit.seed_defaults!
      { kitchen: StockSection.default_for(branch), bun: StockItem.create!(name: "Bun", base_unit: Unit.find_by!(code: "pcs")) }
    end
  end

  before do
    api_post "/api/v1/recipes", { product_id: m[:burger].id, name: "Burger", lines: [ { stock_item_id: set[:bun].id, quantity: 1 } ] }, headers: headers
    expect(response).to have_http_status(:created), response.body
  end

  def receive!(quantity, cost)
    api_post "/api/v1/stock_documents", { kind: "receive", to_section_id: set[:kitchen].id, post: true, lines: [ { stock_item_id: set[:bun].id, quantity: quantity, unit_cost_minor: cost } ] }, headers: headers
    expect(response).to have_http_status(:created), response.body
  end

  def paid!(quantity)
    api_post "/api/v1/orders", { order_type: "walk_in", lines: [ { product_id: m[:burger].id, quantity: quantity } ], place: true }, headers: headers
    expect(response).to have_http_status(:created), response.body
    o = json
    api_post "/api/v1/orders/#{o[:id]}/payments", { payments: [ { method_code: "cash", amount_minor: o[:total_minor], tendered_minor: o[:total_minor] } ] }, headers: headers
    expect(response).to have_http_status(:created), response.body
    o
  end

  def refund!(order)
    api_post "/api/v1/orders/#{order[:id]}/refunds", { amount_minor: order[:total_minor], method_code: "cash", reason: "wrong order", restock: true }, headers: headers # the cashier says it was cancelled before it was made, so the stock comes back (a plain refund keeps it out as waste, 30 Dec 2026)
    expect(response).to have_http_status(:created), response.body
  end

  def bun = within(biz) { StockItem.find(set[:bun].id) }
  def on_hand = within(biz) { StockLevel.where(stock_item_id: set[:bun].id).sum(:quantity).to_i }
  def stock_value = within(biz) { Reports::Stock.value_of(StockLevel.where(stock_item_id: set[:bun].id)) }
  def inventory_account = within(biz) { JournalLine.joins(:gl_account).where(gl_accounts: { code: "1200" }).sum("debit_minor - credit_minor").to_i }

  it "keeps the average of the last receipt when a sale made before the first receipt is refunded" do
    o = paid!(3) # nothing received yet: 3 buns out at cost 0
    receive!(2, 10_000)
    expect([ on_hand, bun.avg_cost_minor_per_base ]).to eq([ -1, 10_000 ])
    refund!(o)
    expect(on_hand).to eq(2)
    expect(bun.avg_cost_minor_per_base).to eq(10_000)
    # Two buns bought at Rs 100: worth Rs 200, which is what the Inventory account holds.
    expect(stock_value).to eq(20_000)
    expect(inventory_account).to eq(20_000)
    # The return row itself still carries the cost its sale went out at, so the cost of goods is undone exactly.
    within(biz) { expect(StockLedgerEntry.where(ref_table: "orders", ref_id: o[:id], kind: "sale_return").pluck(:quantity, :unit_cost_minor, :value_minor)).to eq([ [ 3, 0, 0 ] ]) }
    # And the next sale costs Rs 100, not nothing.
    o2 = paid!(1)
    within(biz) { expect(StockLedgerEntry.where(ref_table: "orders", ref_id: o2[:id], kind: "sale").pluck(:unit_cost_minor, :value_minor)).to eq([ [ 10_000, -10_000 ] ]) }
  end

  # 29 Dec 2026 check: this case asserted Rs 100 and nothing of the valuation, which then stood at Rs 500 against
  # Rs 400 in the Inventory account. Of the 5 that come back, 2 were bought at Rs 50 and 3 are the receipt's at Rs 100.
  it "does not go back to the older cost: the units sold from stock come back at their cost, the ones sold short at the average" do
    receive!(2, 5_000)
    o = paid!(5) # 2 on hand at Rs 50, 5 sold: 3 short
    receive!(3, 10_000)
    expect([ on_hand, bun.avg_cost_minor_per_base ]).to eq([ 0, 10_000 ])
    refund!(o)
    expect(on_hand).to eq(5)
    expect(bun.avg_cost_minor_per_base).to eq(8_000)
    expect(stock_value).to eq(40_000)
    expect(inventory_account).to eq(40_000)
  end

  # 29 Dec 2026 check (stock-server-5): the first fix looked only at a total of zero or below at the moment of the
  # return. A receipt larger than the shortfall leaves the item just above zero, and the refund of the units sold
  # short was then blended in at the short sale's cost (0 before the first receipt): Rs 25 a bun, stock worth Rs 100
  # against Rs 400 in the Inventory account.
  it "keeps the receipt's average when a receipt larger than the shortfall came before the refund" do
    o = paid!(3) # nothing received yet: 3 buns out at cost 0
    receive!(4, 10_000)
    expect([ on_hand, bun.avg_cost_minor_per_base ]).to eq([ 1, 10_000 ])
    refund!(o)
    expect(on_hand).to eq(4)
    expect(bun.avg_cost_minor_per_base).to eq(10_000)
    expect(stock_value).to eq(40_000)
    expect(inventory_account).to eq(40_000)
    o2 = paid!(1)
    within(biz) { expect(StockLedgerEntry.where(ref_table: "orders", ref_id: o2[:id], kind: "sale").pluck(:unit_cost_minor, :value_minor)).to eq([ [ 10_000, -10_000 ] ]) }
  end

  it "keeps the average in the usual case: a few sold before a large first receipt" do
    o = paid!(3)
    receive!(50, 10_000)
    refund!(o)
    expect([ on_hand, bun.avg_cost_minor_per_base ]).to eq([ 50, 10_000 ]) # was Rs 94
    expect(stock_value).to eq(500_000)
    expect(inventory_account).to eq(500_000)
  end

  it "while the item is still short after the receipt, only the units that are back on the shelf are valued" do
    receive!(2, 5_000)
    o = paid!(5) # 3 short
    receive!(2, 10_000) # still 1 short
    expect([ on_hand, bun.avg_cost_minor_per_base ]).to eq([ -1, 10_000 ])
    refund!(o)
    # 4 on the shelf: the 2 bought at Rs 50 and the 2 bought at Rs 100.
    expect([ on_hand, bun.avg_cost_minor_per_base ]).to eq([ 4, 7_500 ])
    expect(stock_value).to eq(30_000)
    expect(inventory_account).to eq(30_000)
  end

  it "leaves the average alone when the return still leaves nothing on hand" do
    a = paid!(3)
    paid!(4)
    receive!(2, 10_000)
    expect([ on_hand, bun.avg_cost_minor_per_base ]).to eq([ -5, 10_000 ])
    refund!(a)
    expect([ on_hand, bun.avg_cost_minor_per_base ]).to eq([ -2, 10_000 ])
  end

  it "a sale made from stock comes back at its own cost when everything was sold since" do
    receive!(2, 5_000)
    o = paid!(2)
    receive!(3, 10_000)
    paid!(3)
    expect([ on_hand, bun.avg_cost_minor_per_base ]).to eq([ 0, 10_000 ])
    refund!(o)
    # The 2 buns on the shelf are the ones bought at Rs 50: Rs 100, the Inventory account's figure.
    expect([ on_hand, bun.avg_cost_minor_per_base ]).to eq([ 2, 5_000 ])
    expect(stock_value).to eq(10_000)
    expect(inventory_account).to eq(10_000)
  end

  # "Sold short" is judged on the item's stock in every section, as the average is. A Kitchen that runs below zero
  # while the Warehouse holds the item sold nothing short: the sale had a true cost, and its return blends at it.
  it "blends as before when only the section was below zero and the item was in stock elsewhere" do
    warehouse = within(biz) { StockSection.find_by!(branch_id: branch.id, slug: "warehouse") }
    api_post "/api/v1/stock_documents", { kind: "receive", to_section_id: warehouse.id, post: true, lines: [ { stock_item_id: set[:bun].id, quantity: 90, unit_cost_minor: 5_000 } ] }, headers: headers
    expect(response).to have_http_status(:created), response.body
    o = paid!(3) # Kitchen 0 -> -3, the item 87, at Rs 50
    within(biz) { expect(StockLedgerEntry.where(ref_table: "orders", ref_id: o[:id], kind: "sale").pluck(:after_qty, :unit_cost_minor)).to eq([ [ -3, 5_000 ] ]) }
    receive!(10, 10_000)
    refund!(o)
    # 90 at Rs 50 and 10 at Rs 100: Rs 5,500 over 100.
    expect(on_hand).to eq(100)
    expect(bun.avg_cost_minor_per_base).to be_within(0.001).of(5_500)
    expect(stock_value).to eq(550_000)
    expect(inventory_account).to eq(550_000)
  end

  it "a reopened order raised while the item is short keeps the average and the books" do
    o = paid!(3)
    receive!(2, 10_000)
    api_post "/api/v1/orders/#{o[:id]}/reopen", {}, headers: headers
    expect(response.status).to be_between(200, 201), response.body
    line = within(biz) { OrderItem.find_by!(order_id: o[:id]) }
    api_patch "/api/v1/orders/#{o[:id]}", { lines: [ { id: line.id, product_id: m[:burger].id, quantity: 4 } ] }, headers: headers
    expect(response).to have_http_status(:ok), response.body
    # The 3 come back and 4 go out at Rs 100: 2 short, worth minus Rs 200 in the stock and in the Inventory account.
    expect([ on_hand, bun.avg_cost_minor_per_base ]).to eq([ -2, 10_000 ])
    expect(stock_value).to eq(-20_000)
    expect(inventory_account).to eq(-20_000)
  end

  # Voiding a stock document replays the item's average from the ledger, where a sale and its return count as a
  # movement that never happened. The figure a refund leaves must be the one that replay gives.
  it "agrees with the replay a later void runs" do
    receive!(2, 5_000)
    o = paid!(5)
    receive!(3, 10_000)
    refund!(o)
    expect(bun.avg_cost_minor_per_base).to eq(8_000)
    api_post "/api/v1/stock_documents", { kind: "receive", to_section_id: set[:kitchen].id, post: true, lines: [ { stock_item_id: set[:bun].id, quantity: 5, unit_cost_minor: 20_000 } ] }, headers: headers
    expect(response).to have_http_status(:created), response.body
    api_post "/api/v1/stock_documents/#{json[:id]}/cancel", { reason: "Typed twice" }, headers: headers
    expect(response).to have_http_status(:ok), response.body
    expect([ on_hand, bun.avg_cost_minor_per_base ]).to eq([ 5, 8_000 ])
    expect(stock_value).to eq(40_000)
    expect(inventory_account).to eq(40_000)
  end

  # Production runs as the easalpha_app role under Row-Level Security: the sum over the item's later rows must see
  # them there too.
  it "works out the same figure as the app role" do
    o = paid!(3)
    receive!(4, 10_000)
    as_app_role { Tenancy::Context.with(biz) { Stock::Deduction.return!(Order.find(o[:id]), reason: "refund") } }
    expect([ on_hand, bun.avg_cost_minor_per_base ]).to eq([ 4, 10_000 ])
    expect(stock_value).to eq(40_000)
    expect(inventory_account).to eq(40_000)
  end

  it "still blends a return into the average while the item is in stock" do
    receive!(10, 5_000)
    o = paid!(3)
    receive!(7, 10_000) # 7 at Rs 50 and 7 at Rs 100: Rs 75
    expect([ on_hand, bun.avg_cost_minor_per_base ]).to eq([ 14, 7_500 ])
    refund!(o)
    expect(on_hand).to eq(17)
    # 14 at Rs 75 and the 3 returned at the Rs 50 they went out at: Rs 1,200 over 17, the Inventory account's figure.
    expect(bun.avg_cost_minor_per_base).to be_within(0.001).of(120_000 / 17.0)
    expect(stock_value).to eq(120_000)
    expect(inventory_account).to eq(120_000)
  end

  it "a receipt with nothing on hand still sets the average to its own cost" do
    receive!(2, 5_000)
    paid!(2)
    receive!(4, 9_000)
    expect([ on_hand, bun.avg_cost_minor_per_base ]).to eq([ 4, 9_000 ])
  end
end
