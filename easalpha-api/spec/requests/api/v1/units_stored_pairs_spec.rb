require "rails_helper"

# 29 Dec 2026 review (recipes-analysis-screens-5): the server converts with the stored conversion pair first
# (Unit#factor_to) while the screens had only each unit's Factor to base, so a unit whose pair differs from its factor
# showed a cost and a quantity that are not what the server stores. GET /units now sends each unit's stored pairs, and
# saving a custom unit's conversion to the base unit of its kind moves its Factor to base with it.
RSpec.describe "Units and their stored conversions", type: :request do
  let!(:owner) { signup_business }
  let(:biz) { owner.business }
  let(:headers) { auth_headers(owner) }
  let(:units) { within(biz) { Unit.seed_defaults!; UnitConversion.seed_defaults!; Unit.all.index_by(&:code) } }

  def listed(code)
    get "/api/v1/units", headers: headers
    expect(response).to have_http_status(:ok), response.body
    json[:data].find { |u| u[:code] == code }
  end

  # What a screen works out from GET /units for one `code` of an item counted in `base`: the pair when one is stored,
  # else the base factors (easalpha-web/src/lib/units.ts factorTo).
  def screen_factor(code, base)
    row = listed(code)
    pair = row[:conversions][base.id.to_sym]
    pair ? BigDecimal(pair) : BigDecimal(row[:factor_to_base]) / BigDecimal(listed(base.code)[:factor_to_base])
  end

  it "sends the stored pairs of a unit whose pair differs from its factor, so a screen converts as the server does" do
    # A unit as the live data can hold it: made with the factor left at 1, the pair saved afterwards.
    pet = within(biz) { Unit.create!(code: "pet12", name: "Pet12", kind: "count", factor_to_base: 1).tap { |u| UnitConversion.set!(from: u, to: units["pcs"], factor: 12) } }
    row = listed("pet12")
    expect(BigDecimal(row[:factor_to_base])).to eq(1) # the old record is not rewritten by reading it
    expect(BigDecimal(row[:conversions][units["pcs"].id.to_sym])).to eq(12)
    expect(BigDecimal(listed("pcs")[:conversions][pet.id.to_sym])).to be_within(0.000001).of(BigDecimal(1) / 12)

    cola = within(biz) { StockItem.create!(name: "Cola", sku: "COLA", base_unit: units["pcs"]) }
    product = within(biz) { Product.create!(category: Category.create!(menu: Menu.create!(name: "Main", is_default: true), name: "Packs"), name: "Party pack", base_price_minor: 200_000) }
    api_post "/api/v1/recipes", { product_id: product.id, name: "Party pack", yield_qty: 1, lines: [ { stock_item_id: cola.id, unit_id: pet.id, quantity: 1 } ] }, headers: headers
    expect(response).to have_http_status(:created), response.body
    stored = BigDecimal(json[:lines].first[:base_quantity])
    expect(stored).to eq(12)
    expect(screen_factor("pet12", units["pcs"])).to eq(stored)
  end

  it "sends the standard pairs both ways and nothing for a unit that has none" do
    units
    within(biz) { Unit.create!(code: "bag", name: "Bag", kind: "weight", factor_to_base: 25_000) } # no pair until the Conversions list seeds one
    expect(BigDecimal(listed("kg")[:conversions][units["g"].id.to_sym])).to eq(1000)
    expect(BigDecimal(listed("g")[:conversions][units["kg"].id.to_sym])).to eq(BigDecimal("0.001"))
    expect(listed("bag")[:conversions]).to eq({})
    expect(screen_factor("bag", units["kg"])).to eq(25) # the base factors, as Unit#factor_to falls back to
    expect(within(biz) { Unit.find_by!(code: "bag").convert(1, to: units["kg"]) }).to eq(25)
  end

  it "moves a custom unit's Factor to base with the conversion saved for it (the Unit Management steps)" do
    units
    api_post "/api/v1/units", { code: "pet12", name: "Pet12", kind: "count", factor_to_base: "1" }, headers: headers # the dialog's default factor
    expect(response).to have_http_status(:created), response.body
    pet_id = json[:id]
    get "/api/v1/unit_conversions", headers: headers # the page lists the conversions, which seeds pet12 -> pcs at 1
    api_post "/api/v1/unit_conversions", { from_unit_id: pet_id, to_unit_id: units["pcs"].id, factor: "12" }, headers: headers
    expect(response).to have_http_status(:ok), response.body

    row = listed("pet12")
    expect(BigDecimal(row[:factor_to_base])).to eq(12)
    expect(BigDecimal(row[:conversions][units["pcs"].id.to_sym])).to eq(12)
    # A unit with no pair of its own with pet12 now converts through the right size too: 1 pet12 is 1 dozen.
    expect(within(biz) { Unit.find(pet_id).convert(1, to: units["dz"]) }).to eq(1)
  end

  it "moves the size when the conversion is typed from the base unit's side" do
    units
    half = within(biz) { Unit.create!(code: "tray", name: "Tray", kind: "count", factor_to_base: 1) }
    api_post "/api/v1/unit_conversions", { from_unit_id: units["pcs"].id, to_unit_id: half.id, factor: "0.04" }, headers: headers # 1 pcs = 0.04 tray
    expect(response).to have_http_status(:ok), response.body
    expect(BigDecimal(listed("tray")[:factor_to_base])).to eq(25)
  end

  it "leaves the sizes alone for a pair between two units that are not a kind's base unit, and for the standard units" do
    units
    carton = within(biz) { Unit.create!(code: "carton", name: "Carton", kind: "count", factor_to_base: 48) }
    api_post "/api/v1/unit_conversions", { from_unit_id: carton.id, to_unit_id: units["dz"].id, factor: "4" }, headers: headers # 1 carton = 4 dz
    expect(response).to have_http_status(:ok), response.body
    expect(BigDecimal(listed("carton")[:factor_to_base])).to eq(48)
    expect(BigDecimal(listed("dz")[:factor_to_base])).to eq(12)
    expect(BigDecimal(listed("carton")[:conversions][units["dz"].id.to_sym])).to eq(4)

    api_post "/api/v1/unit_conversions", { from_unit_id: units["dz"].id, to_unit_id: units["pcs"].id, factor: "12" }, headers: headers
    expect(response).to have_http_status(:ok), response.body
    expect(BigDecimal(listed("dz")[:factor_to_base])).to eq(12)
    expect(BigDecimal(listed("pcs")[:factor_to_base])).to eq(1)
  end
end
