require "rails_helper"

# ARFAPOS admin spec, data pages (23 Dec 2026): selling areas, purchasers and membership cards with their report.
RSpec.describe "ARFAPOS data pages", type: :request do
  let!(:owner) { signup_business }
  let(:biz) { owner.business }
  let(:headers) { auth_headers(owner) }
  let(:m) { build_menu!(biz, with_tax: false) }

  before { within(biz) { PaymentMethod.seed_defaults!(biz) unless PaymentMethod.exists? } }

  describe "selling areas" do
    it "creates an area with categories and staff, counts them, and archives it" do
      cat = within(biz) { Category.first || m[:burger].category }
      api_post "/api/v1/selling_areas", { name: "Tuck shop", category_ids: [ cat.id, SecureRandom.uuid ], membership_ids: [ owner.id ], limit_tills: true }, headers: headers
      expect(response).to have_http_status(:created), response.body
      expect(json).to include(name: "Tuck shop", categories_count: 1, staff_count: 1, limit_tills: true)
      get "/api/v1/selling_areas", headers: headers
      expect(json[:summary]).to include(areas: 1, categories_in_area: 1, staff_in_area: 1)
      expect(json[:summary][:sold_everywhere]).to eq(within(biz) { Category.where(archived_at: nil).count } - 1)
      delete "/api/v1/selling_areas/#{json[:data][0][:id]}", headers: headers
      expect(response).to have_http_status(:no_content)
      get "/api/v1/selling_areas", headers: headers
      expect(json[:data]).to eq([])
    end
  end

  describe "purchasers" do
    it "lists active and retired purchasers and names one on a purchase order" do
      api_post "/api/v1/purchasers", { name: "Rashid", phone: "0300", membership_id: owner.id }, headers: headers
      expect(response).to have_http_status(:created), response.body
      rashid = json
      api_post "/api/v1/purchasers", { name: "Old Buyer" }, headers: headers
      api_patch "/api/v1/purchasers/#{json[:id]}", { active: false }, headers: headers
      expect(json[:active]).to be(false)
      get "/api/v1/purchasers", headers: headers
      expect(json[:data].map { |p| p[:name] }).to eq([ "Rashid" ])
      expect(json[:summary]).to eq(purchasers: 2, active: 1, linked_to_staff: 1)
      get "/api/v1/purchasers", params: { status: "retired" }, headers: headers
      expect(json[:data].map { |p| p[:name] }).to eq([ "Old Buyer" ])
      get "/api/v1/purchasers", params: { status: "all", q: "030" }, headers: headers
      expect(json[:data].map { |p| p[:name] }).to eq([ "Rashid" ])

      supplier = within(biz) { Supplier.create!(name: "Metro") }
      item = within(biz) { Unit.seed_defaults!; StockItem.create!(name: "Flour", sku: "FLR", base_unit: Unit.find_by!(code: "pcs")) }
      api_post "/api/v1/purchase_orders", { supplier_id: supplier.id, purchaser_id: rashid[:id], lines: [ { stock_item_id: item.id, quantity: 2, unit_cost_minor: 1000 } ] }, headers: headers
      expect(response).to have_http_status(:created), response.body
      expect(json).to include(purchaser_id: rashid[:id], purchaser_name: "Rashid")
      delete "/api/v1/purchasers/#{rashid[:id]}", headers: headers
      expect(response).to have_http_status(:conflict)
    end
  end

  describe "membership cards" do
    it "discounts a card holder's order at the till and reports it" do
      api_post "/api/v1/membership_card_types", { name: "Gold", kind: "percent", value: 10, validity_months: 12 }, headers: headers
      expect(response).to have_http_status(:created), response.body
      gold = json
      cust = within(biz) { Customer.create!(name: "Sana", phone: "03001234567") }
      api_post "/api/v1/membership_cards", { customer_id: cust.id, card_type_id: gold[:id] }, headers: headers
      expect(response).to have_http_status(:created), response.body
      expect(json).to include(number: "MC-0001", state: "live", card: "Gold")
      expect(Date.parse(json[:expires_on])).to eq(Date.current >> 12)

      get "/api/v1/membership_card_types", headers: headers
      expect(json[:summary]).to include(active_holders: 1, expiring_30: 0, types_on: 1, discount_this_month_minor: 0)

      api_post "/api/v1/orders", { order_type: "walk_in", customer_id: cust.id, lines: [ { product_id: m[:burger].id, quantity: 2 } ], place: true }, headers: headers
      expect(response).to have_http_status(:created), response.body
      o = json
      disc = o[:discounts].find { |d| d[:kind] == "membership" }
      expect(disc[:amount_minor]).to eq((o[:subtotal_minor] * 0.10).round)
      expect(o[:total_minor]).to eq(o[:subtotal_minor] - disc[:amount_minor])
      api_post "/api/v1/orders/#{o[:id]}/payments", { payments: [ { method_code: "cash", amount_minor: o[:total_minor], tendered_minor: o[:total_minor] } ] }, headers: headers
      expect(response).to have_http_status(:created), response.body

      get "/api/v1/reports/membership_cards", headers: headers
      expect(json[:totals]).to include(discount_minor: disc[:amount_minor], orders: 1, holders_used: 1, avg_order_minor: disc[:amount_minor], cancelled_orders: 0)
      expect(json[:by_card][0]).to include(card: "Gold", live_holders: 1, used_by: 1, orders: 1, discount_minor: disc[:amount_minor], share_percent: 100.0, sales_minor: o[:total_minor])
      expect(json[:by_customer][0]).to include(customer: "Sana", card: "Gold", orders: 1)
      expect(json[:orders][0]).to include(order: o[:label], customer: "Sana", card: "Gold", status: "paid", discount_minor: disc[:amount_minor])
      expect(json[:per_day].sum { |d| d[:discount_minor] }).to eq(disc[:amount_minor])

      # A suspended card gives nothing.
      api_patch "/api/v1/membership_cards/#{MembershipCard.unscoped.last.id}", { status: "suspended" }, headers: headers
      api_post "/api/v1/orders", { order_type: "walk_in", customer_id: cust.id, lines: [ { product_id: m[:burger].id, quantity: 1 } ] }, headers: headers
      expect(json[:discounts].none? { |d| d[:kind] == "membership" }).to be(true)
      get "/api/v1/membership_cards", params: { state: "suspended" }, headers: headers
      expect(json[:data].size).to eq(1)
    end
  end
end
