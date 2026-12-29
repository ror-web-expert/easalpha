require "rails_helper"

# 29 Dec 2026 check of the guest ordering fixes. Three things it found:
#   1. A dish with sizes could be ordered by a guest with no size, or with the size of another dish, and was charged
#      its base price: a Pizza with base Rs 0 and sizes Rs 600 / Rs 1,200 came out at Rs 0. The store page and the QR
#      menu always send a size. A dish priced only by its sizes now needs one, and a size must be the dish's own.
#   2. A dish of a menu outside its hours is off both guest menus but was still taken by its id, and at a QR table
#      with cashier accept off it went straight to the kitchen.
#   3. The kitchen display hid every line not yet sent, not only a guest's round that waits for the cashier: lines a
#      table merge moved onto a sent order were on no screen and no ticket. The merge now sends them to the kitchen.
RSpec.describe "Guest orders: sizes, menu hours, and merged lines on the kitchen display", type: :request do
  let!(:owner) { signup_business }
  let(:biz) { owner.business }
  let!(:m) { build_menu!(biz, with_tax: false) }
  let(:headers) { auth_headers(owner) }
  let(:branch) { within(biz) { Branch.first } }
  let(:t4) { within(biz) { DiningTable.create!(branch: branch, code: "T4", seats: 4) } }
  let(:t5) { within(biz) { DiningTable.create!(branch: branch, code: "T5", seats: 4) } }

  before do
    within(biz) do
      PaymentMethod.seed_defaults!(biz) unless PaymentMethod.exists?
      WebsiteConfig.for_business!.update!(published: true, slug: "karachi-grill")
    end
  end

  def qr!(cashier_accept:) = api_patch("/api/v1/branches/#{branch.id}", { qr_settings: { enabled: true, cashier_accept: cashier_accept, guest_name: false } }, headers: headers)
  def online(line) = api_post("/api/v1/public/storefront/karachi-grill/orders", { lines: [ line ], order_type: "takeaway", customer: { name: "Ayesha", phone: "03001112233" } })
  def at_table(line, table = t4) = api_post("/api/v1/qr/#{table.qr_token}/orders", { client_id: SecureRandom.uuid, lines: [ line ] })

  def refused!(code, message)
    expect(response).to have_http_status(:unprocessable_content), response.body
    expect(json[:error]).to include(code: code, message: message)
  end

  describe "a dish priced by its sizes" do
    let!(:pizza) { within(biz) { Product.create!(category: Category.find_by!(name: "Mains"), name: "Pizza", base_price_minor: 0) } }
    let!(:small) { within(biz) { pizza.variants.create!(name: "Small", price_minor: 60_000) } }
    let!(:large) { within(biz) { pizza.variants.create!(name: "Large", price_minor: 120_000) } }

    before { qr!(cashier_accept: false) }

    it "is refused with no size, on the storefront and at a QR table, and makes no order" do
      online(product_id: pizza.id, quantity: 3)
      refused!("product.size_required", "Choose a size for Pizza.")
      at_table(product_id: pizza.id, quantity: 3)
      refused!("product.size_required", "Choose a size for Pizza.")
      expect(within(biz) { Order.count }).to eq(0)
    end

    it "is refused with the size of another dish" do
      online(product_id: pizza.id, variant_id: m[:double].id, quantity: 1)
      refused!("product.size_required", "Choose a size for Pizza.")
      expect(within(biz) { Order.count }).to eq(0)
    end

    it "is taken with one of its sizes, at that size's price" do
      online(product_id: pizza.id, variant_id: large.id, quantity: 3)
      expect(response).to have_http_status(:created), response.body
      expect(json[:subtotal_minor]).to eq(360_000)
      at_table(product_id: pizza.id, variant_id: small.id, quantity: 2)
      expect(response).to have_http_status(:created), response.body
      expect(json[:subtotal_minor]).to eq(120_000)
    end

    it "refuses a dish that has a base price of its own with the size of another dish, and takes it with no size at its base price" do
      online(product_id: m[:burger].id, variant_id: small.id, quantity: 1)
      refused!("product.size_required", "Choose a size for Zinger Burger.")
      online(product_id: m[:burger].id, quantity: 2) # Rs 450 is the burger's own price; Double is its size
      expect(response).to have_http_status(:created), response.body
      expect(json[:subtotal_minor]).to eq(90_000)
    end

    it "leaves a dish with no sizes, a deal, and the till as they were" do
      online(product_id: m[:chai].id, quantity: 1)
      expect(response).to have_http_status(:created), response.body
      at_table(deal_id: m[:deal].id, quantity: 1)
      expect(response).to have_http_status(:created), response.body
      api_post "/api/v1/orders", { order_type: "takeaway", lines: [ { product_id: pizza.id, quantity: 1 } ], place: true }, headers: headers
      expect(response).to have_http_status(:created), response.body # the till keeps its own rule
    end
  end

  describe "a dish of a menu outside its hours" do
    before do
      now = Time.current.in_time_zone(biz.time_zone)
      within(biz) { m[:menu].update!(time_rules: { "start" => (now + 2.hours).strftime("%H:%M"), "end" => (now + 3.hours).strftime("%H:%M") }) }
    end

    it "is refused at a QR table whose orders go straight to the kitchen" do
      qr!(cashier_accept: false)
      at_table(product_id: m[:chai].id, quantity: 1)
      refused!("product.not_now", "Chai is not served right now. Please ask the staff.")
      within(biz) do
        expect(Order.count).to eq(0)
        expect(KitchenTicket.count).to eq(0)
      end
    end

    it "still reaches the cashier, who accepts or rejects it, where a cashier stands in between" do
      qr!(cashier_accept: true)
      at_table(product_id: m[:chai].id, quantity: 1)
      expect(response).to have_http_status(:created), response.body
      expect(json[:qr_status]).to eq("pending")
      expect(within(biz) { KitchenTicket.count }).to eq(0)
      online(product_id: m[:chai].id, quantity: 1)
      expect(response).to have_http_status(:created), response.body
    end

    it "is taken at the QR table inside the menu's hours" do
      qr!(cashier_accept: false)
      within(biz) { m[:menu].update!(time_rules: {}) }
      at_table(product_id: m[:chai].id, quantity: 1)
      expect(response).to have_http_status(:created), response.body
    end
  end

  describe "the kitchen display" do
    def card(order_id)
      get "/api/v1/kitchen/orders", headers: headers
      expect(response).to have_http_status(:ok), response.body
      found = json[:data].find { |o| o[:id] == order_id }
      found && found[:items].map { |i| [ i[:name], i[:quantity].to_i, i[:status] ] }
    end

    def sent_order!(table)
      api_post "/api/v1/orders", { order_type: "dine_in", table_id: table.id, lines: [ { product_id: m[:burger].id } ], place: true }, headers: headers
      expect(response).to have_http_status(:created), response.body
      json
    end

    it "gets the lines a merge moved onto a sent order: sent, on a ticket and on the card" do
      sent = sent_order!(t4)
      api_post "/api/v1/orders", { order_type: "dine_in", table_id: t5.id, lines: [ { product_id: m[:chai].id, quantity: 2 } ] }, headers: headers
      expect(response).to have_http_status(:created), response.body # held: not sent to the kitchen yet
      api_post "/api/v1/tables/#{t5.id}/merge", { into_table_id: t4.id }, headers: headers
      expect(response).to have_http_status(:ok), response.body

      within(biz) do
        expect(Order.find(sent[:id]).items.map { |i| [ i.name_snapshot, i.status ] }).to contain_exactly([ "Zinger Burger", "sent" ], [ "Chai", "sent" ])
        expect(KitchenTicket.where(order_id: sent[:id]).pluck(:kind)).to contain_exactly("new", "changed")
      end
      expect(card(sent[:id])).to contain_exactly([ "Zinger Burger", 1, "sent" ], [ "Chai", 2, "sent" ])
    end

    it "still lists a line of a running order that is not sent and is not a guest's waiting round" do
      sent = sent_order!(t4)
      # Such a line as older merges left it: pending on a sent order, with no guest round waiting for the cashier.
      within(biz) { Order.find(sent[:id]).items.create!(product: m[:chai], name_snapshot: "Chai", quantity: 2, unit_price_minor: 8_000, status: "pending", station_id: m[:drinks].id) }
      expect(card(sent[:id])).to contain_exactly([ "Zinger Burger", 1, "sent" ], [ "Chai", 2, "pending" ])
    end

    it "keeps a guest's round that waits for the cashier off the card after a merge too" do
      qr!(cashier_accept: true)
      sent = sent_order!(t4)
      at_table({ product_id: m[:chai].id, quantity: 3 }, t4)
      expect(json[:qr_status]).to eq("pending")
      expect(card(sent[:id])).to eq([ [ "Zinger Burger", 1, "sent" ] ])
    end
  end
end
