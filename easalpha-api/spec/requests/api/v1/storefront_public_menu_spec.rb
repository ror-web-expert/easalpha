require "rails_helper"

# 29 Dec 2026 review, online-delivery-guests-1, -3 and -4: what the public storefront publishes. Private feedback from
# the Customer Feedback QR was printed as a review with the guest's name and phone; prices were the base price while
# the order was charged the price of its order type; and the dishes of a menu hidden from online were listed and sold.
RSpec.describe "Storefront: what the public page shows", type: :request do
  let!(:owner) { signup_business }
  let(:biz) { owner.business }
  let!(:m) { build_menu!(biz, with_tax: false) }
  let(:headers) { auth_headers(owner) }

  before { within(biz) { WebsiteConfig.for_business!.update!(published: true, slug: "karachi-grill") } }

  def storefront
    get "/api/v1/public/storefront/karachi-grill"
    expect(response).to have_http_status(:ok), response.body
    json
  end

  describe "reviews" do
    it "keeps private feedback from the feedback QR, with the guest's name and phone, off the page and out of the rating" do
      api_patch "/api/v1/feedback/settings", { mode: "simple" }, headers: headers
      expect(response).to have_http_status(:ok), response.body
      api_post "/api/v1/public/feedback/#{biz.slug}", { kind: "complaint", rating: 1, message: "Waiter was rude", name: "Ali Raza", phone: "03001234567", table: "4" }
      expect(response).to have_http_status(:created), response.body
      api_post "/api/v1/public/storefront/karachi-grill/reviews", { rating: 5, comment: "Best burger in town" }
      expect(response).to have_http_status(:created), response.body

      page = storefront
      expect(page[:reviews][:recent].map { |r| r[:comment] }).to eq([ "Best burger in town" ])
      expect(response.body).not_to include("Ali Raza")
      expect(response.body).not_to include("03001234567")
      expect(page[:reviews][:summary]).to include(total: 1, rated: 1, average: 5.0, one_star: 0)

      # The restaurant still reads it where it belongs.
      get "/api/v1/feedback", headers: headers
      expect(response).to have_http_status(:ok), response.body
      expect(response.body).to include("Waiter was rude")
    end
  end

  describe "prices" do
    def place(order_type, product, variant: nil)
      customer = { name: "Ayesha", phone: "03001112233" }.merge(order_type == "delivery" ? { address: "Street 5" } : {})
      api_post "/api/v1/public/storefront/karachi-grill/orders", { lines: [ { product_id: product.id, variant_id: variant&.id, quantity: 1 }.compact ], order_type: order_type, customer: customer }
      expect(response).to have_http_status(:created), response.body
      json
    end

    it "lists, for delivery and for pickup, the price an order of that type is charged" do
      listed = storefront[:products].find { |p| p[:id] == m[:burger].id }
      expect(listed[:price_minor]).to eq(45_000)
      expect(listed[:prices]).to eq(delivery: 50_000, takeaway: 45_000)
      expect(place("delivery", m[:burger])[:subtotal_minor]).to eq(listed[:prices][:delivery])
      expect(place("takeaway", m[:burger])[:subtotal_minor]).to eq(listed[:prices][:takeaway])
      # A product with no order-type price costs the same either way.
      expect(storefront[:products].find { |p| p[:id] == m[:chai].id }[:prices]).to eq(delivery: 8_000, takeaway: 8_000)
    end

    it "lists a size's own price for each order type, and the branch's price before the business-wide one" do
      branch = within(biz) { Branch.active.order(is_main: :desc).first }
      within(biz) do
        m[:burger].product_prices.create!(order_type: "takeaway", variant_id: m[:double].id, price_minor: 60_000)
        m[:chai].product_prices.create!(order_type: "delivery", price_minor: 12_000)
        m[:chai].product_prices.create!(order_type: "delivery", branch_id: branch.id, price_minor: 11_000)
      end
      page = storefront
      double = page[:products].find { |p| p[:id] == m[:burger].id }[:variants].find { |v| v[:id] == m[:double].id }
      expect(double[:price_minor]).to eq(65_000)
      expect(double[:prices]).to eq(delivery: 65_000, takeaway: 60_000)
      expect(place("takeaway", m[:burger], variant: m[:double])[:subtotal_minor]).to eq(60_000)
      expect(page[:products].find { |p| p[:id] == m[:chai].id }[:prices]).to eq(delivery: 11_000, takeaway: 8_000)
      expect(place("delivery", m[:chai])[:subtotal_minor]).to eq(11_000)
    end
  end

  describe "hidden menus" do
    it "leaves out the categories and dishes of a menu hidden from online, as the QR menu does" do
      api_post "/api/v1/menus", { name: "Staff menu", show_online: false }, headers: headers
      expect(response).to have_http_status(:created), response.body
      menu = json
      api_post "/api/v1/categories", { menu_id: menu[:id], name: "Staff only" }, headers: headers
      expect(response).to have_http_status(:created), response.body
      api_post "/api/v1/products", { category_id: json[:id], name: "Staff Biryani", base_price_minor: 10_000 }, headers: headers
      expect(response).to have_http_status(:created), response.body

      page = storefront
      expect(page[:menus].map { |x| x[:name] }).to eq([ "Main" ])
      expect(page[:categories].map { |c| c[:name] }).to eq(%w[Mains Drinks])
      expect(page[:products].map { |p| p[:name] }).to contain_exactly("Zinger Burger", "Chai")
    end

    it "leaves out a menu outside its hours, a hidden category's dishes and a hidden dish" do
      within(biz) do
        late = Menu.create!(name: "Never now", time_rules: { "days" => [ (Time.current.in_time_zone(biz.time_zone).wday + 2) % 7 + 1 ] })
        Product.create!(category: Category.create!(menu: late, name: "Late night"), name: "Midnight Paratha", base_price_minor: 9_000)
        Category.find_by!(name: "Drinks").update!(show_online: false)
        Product.create!(category: Category.find_by!(name: "Mains"), name: "Off-menu Karahi", base_price_minor: 90_000, show_online: false)
      end
      page = storefront
      expect(page[:menus].map { |x| x[:name] }).to eq([ "Main" ])
      expect(page[:categories].map { |c| c[:name] }).to eq(%w[Mains])
      expect(page[:products].map { |p| p[:name] }).to eq([ "Zinger Burger" ])
    end
  end
end
