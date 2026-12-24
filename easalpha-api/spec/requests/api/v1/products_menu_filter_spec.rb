require "rails_helper"

# ARFAPOS Product Catalog: the Menu selector lists one menu's products (GET /products?menu_id=).
RSpec.describe "Products menu filter", type: :request do
  let!(:owner) { signup_business }
  let(:headers) { auth_headers(owner) }

  def make(menu_name, cat_name, product_name)
    api_post "/api/v1/menus", { name: menu_name }, headers: headers
    menu_id = json[:id]
    api_post "/api/v1/categories", { menu_id: menu_id, name: cat_name }, headers: headers
    cat_id = json[:id]
    api_post "/api/v1/products", { category_id: cat_id, name: product_name, base_price_minor: 100 }, headers: headers
    menu_id
  end

  it "lists only the chosen menu's products and every product without a menu" do
    main = make("Main", "Karahi", "Chicken Karahi")
    make("Ramadan", "Iftar", "Dates Box")
    get "/api/v1/products", params: { menu_id: main }, headers: headers
    expect(json[:data].map { |p| p[:name] }).to eq([ "Chicken Karahi" ])
    get "/api/v1/products", headers: headers
    expect(json[:data].map { |p| p[:name] }.sort).to eq([ "Chicken Karahi", "Dates Box" ])
  end
end
