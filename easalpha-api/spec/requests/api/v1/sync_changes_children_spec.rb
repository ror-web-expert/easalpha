require "rails_helper"

# 29 Dec 2026 review (sync-offline-till-5): the change feed picks a modifier group, a deal, a product, a category and a
# menu by its own updated_at, and the admin saved their modifiers, items, sizes, prices and sort order without touching
# them, so a paired till never got those changes. Each save here is sent as the admin form sends it.
RSpec.describe "The change feed carries what the admin saved inside a menu row", type: :request do
  let!(:owner) { signup_business(whole_rupees: true) }
  let(:biz) { owner.business }
  let!(:m) { build_menu!(biz) }
  let(:admin) { auth_headers(owner) }
  let(:device) { within(biz) { Device.create!(branch: Branch.first, name: "Till", kind: "till", paired_at: Time.current, code: "T5") } }
  let(:cashier) { add_member!(biz, "cashier", pin: "1111") }
  let(:pos) { auth_headers(cashier, app: "pos", device: device) }

  # The till's cursor, taken a while before the admin's save.
  def cursor!
    get "/api/v1/sync/changes", headers: pos
    expect(response).to have_http_status(:ok)
    json[:cursor].tap { travel 2.minutes }
  end

  def feed(since)
    travel 2.minutes
    get "/api/v1/sync/changes", params: { since: since }, headers: pos
    expect(response).to have_http_status(:ok)
    json
  end

  after { travel_back }

  it "sends a modifier group whose modifiers changed: a new price, a new modifier, one taken away" do
    cold = within(biz) { Modifier.create!(modifier_group: m[:spice], name: "Mild", price_minor: 0) }
    since = cursor!
    api_patch "/api/v1/modifier_groups/#{m[:spice].id}", { name: "Spice", min_select: 0, max_select: 1, required: false,
                                                           modifiers: [ { id: m[:hot].id, name: "Extra hot", price_minor: 6_000 }, { name: "Extra cheese", price_minor: 8_000 } ] }, headers: admin
    expect(response).to have_http_status(:ok)
    group = feed(since)[:modifier_groups].find { |g| g[:id] == m[:spice].id }
    expect(group).to be_present
    expect(group[:modifiers].map { |x| [ x[:name], x[:price_minor] ] }).to eq([ [ "Extra hot", 6_000 ], [ "Extra cheese", 8_000 ] ])
    expect(group[:modifiers].map { |x| x[:id] }).not_to include(cold.id)
  end

  it "sends a deal whose items changed" do
    since = cursor!
    api_patch "/api/v1/deals/#{m[:deal].id}", { name: "Lunch Box", price_minor: 50_000, items: [ { product_id: m[:burger].id, quantity: 2 } ] }, headers: admin
    expect(response).to have_http_status(:ok)
    deal = feed(since)[:deals].find { |d| d[:id] == m[:deal].id }
    expect(deal).to be_present
    expect(deal[:items].map { |i| [ i[:product_id], i[:quantity] ] }).to eq([ [ m[:burger].id, 2 ] ])
  end

  it "sends a product whose size price, order-type price or modifier groups changed" do
    since = cursor!
    api_patch "/api/v1/products/#{m[:burger].id}", { name: "Zinger Burger", base_price_minor: 45_000, variants: [ { id: m[:double].id, name: "Double", price_minor: 70_000 } ] }, headers: admin
    expect(response).to have_http_status(:ok)
    burger = feed(since)[:products].find { |p| p[:id] == m[:burger].id }
    expect(burger&.dig(:variants)&.map { |v| v[:price_minor] }).to eq([ 70_000 ])

    since = cursor!
    api_patch "/api/v1/products/#{m[:burger].id}", { name: "Zinger Burger", base_price_minor: 45_000, prices: [ { order_type: "delivery", price_minor: 52_000 } ] }, headers: admin
    expect(response).to have_http_status(:ok)
    burger = feed(since)[:products].find { |p| p[:id] == m[:burger].id }
    expect(burger&.dig(:prices)&.map { |p| p[:price_minor] }).to eq([ 52_000 ])

    # The last order-type price and the last modifier group taken off: nothing is created, the old rows only go.
    since = cursor!
    api_patch "/api/v1/products/#{m[:burger].id}", { name: "Zinger Burger", base_price_minor: 45_000, prices: [], modifier_group_ids: [] }, headers: admin
    expect(response).to have_http_status(:ok)
    burger = feed(since)[:products].find { |p| p[:id] == m[:burger].id }
    expect(burger).to be_present
    expect(burger[:prices]).to eq([])
    expect(burger[:modifier_group_ids]).to eq([])
  end

  it "sends products, categories and menus put in a new order" do
    other = within(biz) { Menu.create!(name: "Breakfast") }
    since = cursor!
    api_post "/api/v1/products/reorder", { ids: [ m[:chai].id, m[:burger].id ] }, headers: admin
    expect(response.status).to be_between(200, 204)
    categories = within(biz) { Category.order(:sort_order, :name).pluck(:id) }
    api_post "/api/v1/categories/reorder", { ids: categories.reverse }, headers: admin
    expect(response).to have_http_status(:ok)
    api_post "/api/v1/menus/reorder", { ids: [ other.id, m[:menu].id ] }, headers: admin
    expect(response).to have_http_status(:ok)
    changes = feed(since)
    expect(changes[:products].sort_by { |p| p[:sort_order] }.map { |p| p[:name] }).to eq([ "Chai", "Zinger Burger" ])
    expect(changes[:categories].sort_by { |c| c[:sort_order] }.map { |c| c[:id] }).to eq(categories.reverse)
    expect(changes[:menus].map { |x| x[:id] }).to match_array([ other.id, m[:menu].id ])
  end

  it "sends the products of an archived modifier group again, without it" do
    since = cursor!
    delete "/api/v1/modifier_groups/#{m[:spice].id}", headers: admin
    expect(response).to have_http_status(:no_content)
    burger = feed(since)[:products].find { |p| p[:id] == m[:burger].id }
    expect(burger).to be_present
    expect(burger[:modifier_group_ids]).to eq([])
  end

  # 29 Dec 2026 check: the default flag left the old tax rate and the old menu with update_all and no updated_at, so the
  # feed sent the new default alone and a paired till kept two. It charges the first default it finds on a product
  # without a rate of its own: a chai went out at the old 16% while the server said 13%.
  it "sends the tax rate and the menu that stop being the default, not only the new one" do
    since = cursor!
    api_post "/api/v1/tax_rates", { name: "SRB 13%", rate: 13, inclusive: false, authority: "srb", is_default: true }, headers: admin
    expect(response).to have_http_status(:created).or(have_http_status(:ok)), response.body
    api_post "/api/v1/menus", { name: "Breakfast", is_default: true }, headers: admin
    expect(response).to have_http_status(:created).or(have_http_status(:ok)), response.body
    changes = feed(since)
    expect(changes[:tax_rates].map { |t| [ t[:name], t[:is_default] ] }).to contain_exactly([ "PRA 16%", false ], [ "SRB 13%", true ])
    expect(changes[:menus].map { |x| [ x[:name], x[:is_default] ] }).to contain_exactly([ "Main", false ], [ "Breakfast", true ])
  end

  it "leaves the other tax rates and menus out when the default one is saved again" do
    within(biz) do
      TaxRate.create!(name: "Zero", rate: 0, authority: "none")
      Menu.create!(name: "Breakfast")
    end
    since = cursor!
    api_patch "/api/v1/tax_rates/#{m[:tax].id}", { name: "PRA 16% (food)", is_default: true }, headers: admin
    expect(response).to have_http_status(:ok), response.body
    api_patch "/api/v1/menus/#{m[:menu].id}", { name: "Main menu", is_default: true }, headers: admin
    expect(response).to have_http_status(:ok), response.body
    changes = feed(since)
    expect(changes[:tax_rates].map { |t| t[:name] }).to eq([ "PRA 16% (food)" ])
    expect(changes[:menus].map { |x| x[:name] }).to eq([ "Main menu" ])
  end

  it "still sends nothing when nothing was saved" do
    since = cursor!
    changes = feed(since)
    expect(changes.values_at(:modifier_groups, :deals, :products, :categories, :menus)).to all(eq([]))
  end
end
