require "rails_helper"

# 29 Dec 2026 review (stock-server-9): ticking Default ("Sales deduct here") on a section left the flag on the
# section that had it. Two or three sections then showed the badge and sales went on taking stock from whichever
# sorted first, not from the one the user had just chosen. Saving a section as the default now makes it the only
# default of its branch, the way COGS Primary already works.
RSpec.describe "The default stock section of a branch", type: :request do
  let!(:owner) { signup_business }
  let(:biz) { owner.business }
  let(:headers) { auth_headers(owner) }
  let(:branch) { within(biz) { Branch.order(:created_at).first } }
  let!(:m) { build_menu!(biz, with_tax: false) }
  # 100 buns in each of Kitchen (the default a branch starts with) and Warehouse; a Burger takes one bun and its
  # recipe is left on "Default section".
  let!(:stock) do
    within(biz) do
      PaymentMethod.seed_defaults!(biz) unless PaymentMethod.exists?
      Unit.seed_defaults!
      kitchen, warehouse = StockSection.ensure_system!(branch)
      bun = StockItem.create!(name: "Bun", base_unit: Unit.find_by!(code: "pcs"))
      [ kitchen, warehouse ].each do |section|
        Stock::Posting.post!(Stock::Posting.create!({ kind: "receive", to_section_id: section.id }, lines: [ { stock_item_id: bun.id, quantity: 100, unit_cost_minor: 10_000 } ], actor: owner, branch: branch), actor: owner)
      end
      { bun: bun, kitchen: kitchen, warehouse: warehouse }
    end
  end

  before do
    api_post "/api/v1/recipes", { product_id: m[:burger].id, name: "Burger", lines: [ { stock_item_id: stock[:bun].id, quantity: 1 } ] }, headers: headers
    expect(response).to have_http_status(:created), response.body
  end

  # What the Sections page sends when the dialog is saved (sections/page.tsx: submit).
  def form(section, **changes)
    { name: section.name, slug: section.slug, sort_order: section.sort_order, is_default: section.is_default, cogs_primary: section.cogs_primary }.merge(changes)
  end

  def sell!(quantity)
    api_post "/api/v1/orders", { order_type: "takeaway", lines: [ { product_id: m[:burger].id, quantity: quantity } ], place: true }, headers: headers
    expect(response).to have_http_status(:created), response.body
    o = json
    api_post "/api/v1/orders/#{o[:id]}/payments", { payments: [ { method_code: "cash", amount_minor: o[:total_minor], tendered_minor: o[:total_minor] } ] }, headers: headers
    expect(response).to have_http_status(:created), response.body
    within(biz) { StockLedgerEntry.where(ref_table: "orders", ref_id: o[:id]).map { |e| [ e.stock_section.name, e.quantity.to_i ] } }
  end

  def defaults = within(biz) { StockSection.active.where(branch_id: branch.id, is_default: true).order(:name).pluck(:name) }

  it "moves the flag when Default is ticked on another section, and sales then take stock from that section" do
    expect(defaults).to eq([ "Kitchen" ])
    api_patch "/api/v1/stock_sections/#{stock[:warehouse].id}", form(stock[:warehouse], is_default: true), headers: headers
    expect(response).to have_http_status(:ok), response.body
    expect(json[:is_default]).to be(true)
    expect(defaults).to eq([ "Warehouse" ])
    expect(sell!(2)).to eq([ [ "Warehouse", -2 ] ])
  end

  it "moves the flag to a new section created with Default ticked" do
    api_post "/api/v1/stock_sections", { name: "Bar", sort_order: 5, is_default: true, cogs_primary: false }, headers: headers
    expect(response).to have_http_status(:created), response.body
    expect(defaults).to eq([ "Bar" ])
    expect(sell!(2)).to eq([ [ "Bar", -2 ] ])
    # The reviewer's case: Bar, then Warehouse. The last one ticked is the one.
    api_patch "/api/v1/stock_sections/#{stock[:warehouse].id}", form(stock[:warehouse], is_default: true), headers: headers
    expect(defaults).to eq([ "Warehouse" ])
    expect(sell!(3)).to eq([ [ "Warehouse", -3 ] ])
  end

  it "leaves the default of another branch alone" do
    api_post "/api/v1/branches", { name: "Second" }, headers: headers
    expect(response).to have_http_status(:created), response.body
    other = within(biz) { Branch.find(json[:id]) }
    far_kitchen = within(biz) { StockSection.ensure_system!(other).first }
    api_patch "/api/v1/stock_sections/#{stock[:warehouse].id}", form(stock[:warehouse], is_default: true), headers: headers
    expect(within(biz) { far_kitchen.reload.is_default }).to be(true)
  end

  it "does not touch the flag on a save that says nothing about it" do
    # A branch on the live server may already hold two flagged sections. The "Make COGS Primary" button sends only
    # cogs_primary: it must not also move where sales take their stock from.
    within(biz) { stock[:warehouse].update_columns(is_default: true) }
    api_patch "/api/v1/stock_sections/#{stock[:warehouse].id}", { cogs_primary: true }, headers: headers
    expect(response).to have_http_status(:ok), response.body
    expect(defaults).to eq(%w[Kitchen Warehouse])
    api_patch "/api/v1/stock_sections/#{stock[:kitchen].id}", { name: "Main kitchen", is_default: false }, headers: headers
    expect(defaults).to eq([ "Warehouse" ])
  end
end
