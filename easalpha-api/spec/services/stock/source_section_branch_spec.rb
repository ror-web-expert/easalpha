require "rails_helper"

# 29 Dec 2026 review (recipes-costing-server-7): a recipe is shared by every branch, its Source section is one
# branch's section (the form lists the sections of the branch the owner is in). A sale at another branch took the
# stock out of that first branch's section and booked the cost of goods there: the selling branch showed sales with
# no cost, the other one a cost with no sales. A source section counts only at its own branch; anywhere else the sale
# takes the selling branch's default section, as a recipe left on "Default section" does.
RSpec.describe "Stock::Deduction and a recipe's source section at another branch", type: :request do
  let!(:owner) { signup_business }
  let(:biz) { owner.business }
  let(:headers) { auth_headers(owner) }
  let(:branch) { within(biz) { Branch.order(:created_at).first } }
  let!(:m) { build_menu!(biz, with_tax: false) }
  let(:other) do
    api_post "/api/v1/branches", { name: "Second" }, headers: headers
    expect(response).to have_http_status(:created), response.body
    within(biz) { Branch.find(json[:id]) }
  end
  let(:far) { auth_headers(owner, branch: other) }
  # 100 buns at Rs 100 in each of: this branch's Kitchen and Warehouse, the other branch's Kitchen.
  let!(:stock) do
    within(biz) do
      PaymentMethod.seed_defaults!(biz) unless PaymentMethod.exists?
      Unit.seed_defaults!
      kitchen, warehouse = StockSection.ensure_system!(branch)
      far_kitchen, = StockSection.ensure_system!(other)
      bun = StockItem.create!(name: "Bun", base_unit: Unit.find_by!(code: "pcs"))
      { kitchen => branch, warehouse => branch, far_kitchen => other }.each do |section, at|
        Stock::Posting.post!(Stock::Posting.create!({ kind: "receive", to_section_id: section.id }, lines: [ { stock_item_id: bun.id, quantity: 100, unit_cost_minor: 10_000 } ], actor: owner, branch: at), actor: owner)
      end
      { bun: bun, kitchen: kitchen, warehouse: warehouse, far_kitchen: far_kitchen }
    end
  end

  # The Burger recipe takes its bun from this branch's Warehouse.
  before do
    api_post "/api/v1/recipes", { product_id: m[:burger].id, name: "Burger", source_section_id: stock[:warehouse].id, lines: [ { stock_item_id: stock[:bun].id, quantity: 1 } ] }, headers: headers
    expect(response).to have_http_status(:created), response.body
  end

  def paid!(quantity, h)
    api_post "/api/v1/orders", { order_type: "takeaway", lines: [ { product_id: m[:burger].id, quantity: quantity } ], place: true }, headers: h
    expect(response).to have_http_status(:created), response.body
    o = json
    api_post "/api/v1/orders/#{o[:id]}/payments", { payments: [ { method_code: "cash", amount_minor: o[:total_minor], tendered_minor: o[:total_minor] } ] }, headers: h
    expect(response).to have_http_status(:created), response.body
    json[:order]
  end

  def levels = within(biz) { %i[kitchen warehouse far_kitchen].map { |k| StockLevel.find_by(stock_section_id: stock[k].id, stock_item_id: stock[:bun].id).quantity.to_i } }
  def cogs(at) = within(biz) { -StockLedgerEntry.where(branch_id: at.id, kind: %w[sale sale_return packaging]).sum(:value_minor).to_i }

  it "takes the selling branch's own stock and books the cost of goods to the selling branch" do
    o = paid!(5, far)
    expect(within(biz) { Order.find(o[:id]).branch_id }).to eq(other.id)
    expect(levels).to eq([ 100, 100, 95 ])
    within(biz) do
      rows = StockLedgerEntry.where(ref_table: "orders", ref_id: o[:id])
      expect(rows.map { |e| [ e.kind, e.quantity.to_i, e.branch_id, e.stock_section_id ] }).to eq([ [ "sale", -5, other.id, stock[:far_kitchen].id ] ])
    end
    expect([ cogs(other), cogs(branch) ]).to eq([ 50_000, 0 ])
  end

  it "still takes the source section at the branch that section belongs to" do
    paid!(5, headers)
    expect(levels).to eq([ 100, 95, 100 ])
    expect([ cogs(branch), cogs(other) ]).to eq([ 50_000, 0 ])
  end

  it "gives a refunded sale back to the section it was taken from" do
    o = paid!(5, far)
    api_post "/api/v1/orders/#{o[:id]}/refunds", { amount_minor: o[:total_minor], method_code: "cash", reason: "wrong order", restock: true }, headers: far # the cashier says it was cancelled before it was made, so the stock comes back (a plain refund keeps it out as waste, 30 Dec 2026)
    expect(response).to have_http_status(:created), response.body
    expect(levels).to eq([ 100, 100, 100 ])
    expect(cogs(other)).to eq(0)
  end
end
