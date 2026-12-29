require "rails_helper"

# 29 Dec 2026 review (recipes-analysis-screens-7): a stock item with no stock could be archived while a recipe still
# used it. The recipe then could not be saved (404 "Not found", no item named), and every sale went on taking the
# archived item below zero, out of sight: it is in no list and no stock document can name it. Archiving is refused
# while a sale would still take the item, and the refusal says where it is used.
RSpec.describe "Archiving a stock item that is still in use", type: :request do
  let!(:owner) { signup_business }
  let(:biz) { owner.business }
  let(:headers) { auth_headers(owner) }
  let(:branch) { within(biz) { Branch.order(:created_at).first } }
  let!(:m) { build_menu!(biz) }
  let(:pcs) { within(biz) { Unit.seed_defaults!; Unit.find_by!(code: "pcs") } }

  def item!(name)
    api_post "/api/v1/stock_items", { name: name, base_unit_id: pcs.id }, headers: headers
    expect(response).to have_http_status(:created), response.body
    json
  end

  def archive(item, h = headers)
    delete "/api/v1/stock_items/#{item[:id]}", headers: h
    response.status
  end

  def archived?(item) = within(biz) { StockItem.find(item[:id]).archived_at.present? }

  it "refuses while an active recipe uses the item, names the recipe, and archives once the recipe lets go of it" do
    bun = item!("Bun")
    patty = item!("Patty")
    api_post "/api/v1/recipes", { product_id: m[:burger].id, name: "Burger", lines: [ { stock_item_id: bun[:id], quantity: 1 }, { stock_item_id: patty[:id], quantity: 1 } ] }, headers: headers
    expect(response).to have_http_status(:created), response.body
    recipe = json

    expect(archive(bun)).to eq(409), response.body
    expect(json[:error]).to include(code: "stock.item_in_use")
    expect(json[:error][:message]).to include("Bun", "the recipe Burger")
    expect(archived?(bun)).to be false

    # The recipe still saves, and the item is still in the list.
    lines = recipe[:lines].map { |l| { stock_item_id: l[:stock_item_id], unit_id: l[:unit_id], quantity: l[:stock_item_id] == patty[:id] ? "2" : l[:quantity] } }
    api_patch "/api/v1/recipes/#{recipe[:id]}", { name: "Burger", lines: lines }, headers: headers
    expect(response).to have_http_status(:ok), response.body
    get "/api/v1/stock_items", headers: headers
    expect(json[:data].map { |i| i[:name] }).to include("Bun")

    # Taken out of the recipe, it can go.
    api_patch "/api/v1/recipes/#{recipe[:id]}", { name: "Burger", lines: lines.reject { |l| l[:stock_item_id] == bun[:id] } }, headers: headers
    expect(response).to have_http_status(:ok), response.body
    expect(archive(bun)).to eq(204), response.body
    expect(archived?(bun)).to be true
  end

  it "does not count a recipe that was itself archived" do
    bun = item!("Bun")
    api_post "/api/v1/recipes", { product_id: m[:burger].id, name: "Burger", lines: [ { stock_item_id: bun[:id], quantity: 1 } ] }, headers: headers
    delete "/api/v1/recipes/#{json[:id]}", headers: headers
    expect(response).to have_http_status(:no_content), response.body
    expect(archive(bun)).to eq(204), response.body
  end

  it "refuses for each other place a sale or a prep batch takes the item from, and names it" do
    box = item!("Box")
    api_put "/api/v1/products/#{m[:burger].id}/consumables", { rows: [ { order_type: "takeaway", stock_item_id: box[:id], quantity: 1, unit_id: pcs.id } ] }, headers: headers
    expect(response).to have_http_status(:ok), response.body
    expect(archive(box)).to eq(409), response.body
    expect(json[:error]).to include(code: "stock.item_in_use")
    expect(json[:error][:message]).to include("Order Inventory", "Zinger Burger")

    bag = item!("Bag")
    api_post "/api/v1/packaging_rules", { order_type: "delivery", stock_item_id: bag[:id], quantity: 1 }, headers: headers
    expect(response).to have_http_status(:created), response.body
    expect(archive(bag)).to eq(409), response.body
    expect(json[:error][:message]).to include("Order Inventory", "Delivery")

    chilli = item!("Chilli")
    within(biz) { m[:hot].update!(stock_item_id: chilli[:id], quantity: 1) }
    expect(archive(chilli)).to eq(409), response.body
    expect(json[:error][:message]).to include("Extra hot")

    sauce = item!("Sauce")
    tomato = item!("Tomato")
    api_post "/api/v1/recipes", { name: "House sauce", output_stock_item_id: sauce[:id], yield_qty: 10, lines: [ { stock_item_id: tomato[:id], quantity: 5 } ] }, headers: headers
    expect(response).to have_http_status(:created), response.body
    expect(archive(sauce)).to eq(409), response.body
    expect(json[:error][:message]).to include("House sauce")
    expect(archive(tomato)).to eq(409), response.body
    expect(json[:error][:message]).to include("the recipe House sauce")
    expect([ box, bag, chilli, sauce, tomato ].map { |i| archived?(i) }).to all(be false)
  end

  it "says where the stock is when another branch still holds some" do
    bun = item!("Bun")
    api_post "/api/v1/branches", { name: "Second" }, headers: headers
    expect(response).to have_http_status(:created), response.body
    far = headers.merge("X-Branch-Id" => json[:id])
    get "/api/v1/stock_sections", headers: far
    far_kitchen = json[:data].find { |s| s[:name] == "Kitchen" }
    api_post "/api/v1/stock_documents", { kind: "receive", to_section_id: far_kitchen[:id], post: true, lines: [ { stock_item_id: bun[:id], quantity: 5, unit_cost_minor: 1_000 } ] }, headers: far
    expect(response).to have_http_status(:created), response.body

    # At this branch the item shows nothing on hand, so the refusal has to say where the stock is.
    get "/api/v1/stock_items/#{bun[:id]}", headers: headers
    expect(json[:quantity]).to eq("0")
    expect(archive(bun)).to eq(409), response.body
    expect(json[:error]).to include(code: "stock.item_has_stock")
    expect(json[:error][:message]).to include("Bun", "Kitchen (Second)")
    expect(archived?(bun)).to be false
  end

  it "names the item when a recipe still lists one that was archived before this rule" do
    bun = item!("Bun")
    patty = item!("Patty")
    api_post "/api/v1/recipes", { product_id: m[:burger].id, name: "Burger", lines: [ { stock_item_id: bun[:id], quantity: 1 }, { stock_item_id: patty[:id], quantity: 1 } ] }, headers: headers
    recipe = json
    within(biz) { StockItem.find(bun[:id]).update_columns(archived_at: Time.current) } # as the live data may hold it
    lines = recipe[:lines].map { |l| { stock_item_id: l[:stock_item_id], unit_id: l[:unit_id], quantity: l[:quantity] } }
    api_patch "/api/v1/recipes/#{recipe[:id]}", { name: "Burger", lines: lines }, headers: headers
    expect(response).to have_http_status(:unprocessable_content), response.body
    expect(json[:error]).to include(code: "recipe.item_archived")
    expect(json[:error][:message]).to include("Bun")
    # Nothing of the refused save stays, and without that line the recipe saves.
    get "/api/v1/recipes/#{recipe[:id]}", headers: headers
    expect(json[:lines].size).to eq(2)
    api_patch "/api/v1/recipes/#{recipe[:id]}", { name: "Burger", lines: lines.reject { |l| l[:stock_item_id] == bun[:id] } }, headers: headers
    expect(response).to have_http_status(:ok), response.body
    expect(json[:lines].map { |l| l[:item_name] }).to eq([ "Patty" ])
  end
end
