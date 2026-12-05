require "rails_helper"

# Settings, Charges & Tax, Tax: the owner stops charging tax without deleting the rates. A rate marked inactive is no
# longer charged either, as the till already prices it (before, the server still charged a product's inactive rate).
RSpec.describe "Tax switch", type: :request do
  let!(:owner) { signup_business }
  let(:biz) { owner.business }
  let!(:m) { build_menu!(biz) } # Zinger Burger Rs 450, 16% on top
  let(:headers) { auth_headers(owner) }

  def burger_order
    api_post "/api/v1/orders", { order_type: "walk_in", lines: [ { product_id: m[:burger].id, quantity: 1 } ] }, headers: headers
    expect(response).to have_http_status(:created), response.body
    json
  end

  it "charges tax while on, and none on new orders once switched off" do
    expect(burger_order[:tax_minor]).to eq(7_200)
    Setting.write!(biz, { "tax.enabled" => false })
    o = burger_order
    expect(o[:tax_minor]).to eq(0)
    expect(o[:total_minor]).to eq(45_000)
  end

  it "refuses the till's tax rate choice while tax is off, and still takes No Tax" do
    o = burger_order
    Setting.write!(biz, { "tax.enabled" => false })
    rate = within(biz) { TaxRate.first }
    api_post "/api/v1/orders/#{o[:id]}/tax_choice", { tax_rate_id: rate.id }, headers: headers
    expect(response).to have_http_status(:conflict)
    expect(json.dig(:error, :code)).to eq("tax.disabled")
    api_post "/api/v1/orders/#{o[:id]}/tax_choice", { none: true }, headers: headers
    expect(response).to have_http_status(:ok), response.body
  end

  it "no longer charges a product's rate once it is marked inactive" do
    within(biz) { TaxRate.first.update!(active: false) }
    expect(burger_order[:tax_minor]).to eq(0)
  end

  it "shows the switch on the Charges & Tax screen, on by default" do
    get "/api/v1/settings", headers: headers
    row = json[:groups][:charges_tax][:screens][:Tax].find { |k| k[:key] == "tax.enabled" }
    expect(row[:value]).to be(true)
  end
end
