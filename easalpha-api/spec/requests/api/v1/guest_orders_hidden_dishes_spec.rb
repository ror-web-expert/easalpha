require "rails_helper"

# 29 Dec 2026 review, online-delivery-guests-4: a guest could order, by its id, a dish the guest menus do not show (a
# dish hidden from online, or one of a hidden category or menu), on the storefront and at a QR table; and the QR menu
# listed a deal hidden from online. Staff still sell all of them at the till.
RSpec.describe "Guest orders: only what the guest menu shows", type: :request do
  let!(:owner) { signup_business }
  let(:biz) { owner.business }
  let!(:m) { build_menu!(biz, with_tax: false) }
  let(:headers) { auth_headers(owner) }
  let(:branch) { within(biz) { Branch.first } }
  let(:table) { within(biz) { DiningTable.create!(branch: branch, code: "T4", seats: 4) } }
  let!(:staff_dish) do
    within(biz) do
      menu = Menu.create!(name: "Staff menu", show_online: false)
      Product.create!(category: Category.create!(menu: menu, name: "Staff only"), name: "Staff Biryani", base_price_minor: 10_000)
    end
  end

  before do
    within(biz) do
      PaymentMethod.seed_defaults!(biz) unless PaymentMethod.exists?
      WebsiteConfig.for_business!.update!(published: true, slug: "karachi-grill")
    end
    api_patch("/api/v1/branches/#{branch.id}", { qr_settings: { enabled: true, cashier_accept: false, guest_name: false } }, headers: headers)
  end

  def online(line) = api_post("/api/v1/public/storefront/karachi-grill/orders", { lines: [ line ], order_type: "takeaway", customer: { name: "Ayesha", phone: "03001112233" } })
  def at_table(line) = api_post("/api/v1/qr/#{table.qr_token}/orders", { client_id: SecureRandom.uuid, lines: [ line ] })

  def refused!(name)
    expect(response).to have_http_status(:unprocessable_content), response.body
    expect(json[:error][:code]).to eq("product.not_online")
    expect(json[:error][:message]).to include(name)
  end

  it "refuses a dish of a menu hidden from online, on the storefront and at a QR table, and makes no order" do
    online(product_id: staff_dish.id, quantity: 1)
    refused!("Staff Biryani")
    at_table(product_id: staff_dish.id, quantity: 1)
    refused!("Staff Biryani")
    expect(within(biz) { Order.count }).to eq(0)
  end

  it "refuses a dish hidden from online and a dish of a hidden category" do
    within(biz) do
      m[:chai].update!(show_online: false)
      Category.find_by!(name: "Mains").update!(show_online: false)
    end
    online(product_id: m[:chai].id, quantity: 1)
    refused!("Chai")
    at_table(product_id: m[:burger].id, quantity: 1)
    refused!("Zinger Burger")
    expect(within(biz) { Order.count }).to eq(0)
  end

  it "keeps a deal hidden from online off the QR menu and refuses it when a guest orders it" do
    get "/api/v1/qr/#{table.qr_token}"
    expect(json[:deals].map { |d| d[:name] }).to eq([ "Lunch Box" ])
    api_patch "/api/v1/deals/#{m[:deal].id}", { show_online: false }, headers: headers
    expect(response).to have_http_status(:ok), response.body
    get "/api/v1/qr/#{table.qr_token}"
    expect(json[:deals]).to eq([])
    at_table(deal_id: m[:deal].id, quantity: 1)
    refused!("Lunch Box")
  end

  it "still takes what the menus show, a guest's round too, and the till still sells the hidden dish" do
    online(product_id: m[:burger].id, quantity: 1)
    expect(response).to have_http_status(:created), response.body
    at_table(product_id: m[:chai].id, quantity: 1)
    expect(response).to have_http_status(:created), response.body
    at_table(deal_id: m[:deal].id, quantity: 1)
    expect(response).to have_http_status(:created), response.body
    # A round on the table's open order is checked the same way.
    at_table(product_id: staff_dish.id, quantity: 1)
    refused!("Staff Biryani")
    api_post "/api/v1/orders", { order_type: "takeaway", lines: [ { product_id: staff_dish.id } ], place: true }, headers: headers
    expect(response).to have_http_status(:created), response.body
  end

  it "answers not found, as before, for a dish the business does not have or an id that is not one" do
    online(product_id: SecureRandom.uuid, quantity: 1)
    expect(response).to have_http_status(:not_found), response.body
    at_table(product_id: "not-an-id", quantity: 1)
    expect(response).to have_http_status(:not_found), response.body
    at_table(product_id: { "a" => 1 }, quantity: 1)
    expect(response.status).to be < 500
  end

  it "answers a repeated submit with the first order even when the dish was hidden since" do
    key = SecureRandom.uuid
    api_post "/api/v1/qr/#{table.qr_token}/orders", { client_id: key, lines: [ { product_id: m[:chai].id, quantity: 1 } ] }
    expect(response).to have_http_status(:created), response.body
    first = json[:id]
    within(biz) { m[:chai].update!(show_online: false) }
    api_post "/api/v1/qr/#{table.qr_token}/orders", { client_id: key, lines: [ { product_id: m[:chai].id, quantity: 1 } ] }
    expect(response).to have_http_status(:created), response.body
    expect(json[:id]).to eq(first)
  end
end
