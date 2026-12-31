require "rails_helper"

# 29 Dec 2026 review, online-delivery-guests-9: the accept-or-reject queue of online and QR orders let kitchen.view
# through, so a kitchen-only login (the default Kitchen role, or a member holding only KDS) read guests' phone numbers
# and addresses there and accepted or rejected their orders. The queue is for sessions that take orders.
RSpec.describe "Online & QR orders queue: a kitchen-only login", type: :request do
  let!(:owner) { signup_business }
  let(:biz) { owner.business }
  let!(:m) { build_menu!(biz, with_tax: false) }
  let(:headers) { auth_headers(owner) }
  let(:branch) { within(biz) { Branch.first } }
  let(:cook) { add_member!(biz, "kitchen", pin: "7777") }
  let(:cook_headers) do
    cook
    kds = within(biz) { Device.create!(branch: branch, name: "KDS", kind: "kitchen", paired_at: Time.current) }
    api_post "/api/v1/devices/pin_login", { pin: "7777" }, headers: device_headers(kds)
    expect(response).to have_http_status(:ok), response.body
    { "Authorization" => "Bearer #{json[:access_token]}", "Content-Type" => "application/json" }
  end

  before do
    within(biz) do
      PaymentMethod.seed_defaults!(biz) unless PaymentMethod.exists?
      WebsiteConfig.for_business!.update!(published: true, slug: "karachi-grill")
    end
  end

  def online_order!
    api_post "/api/v1/public/storefront/karachi-grill/orders", { lines: [ { product_id: m[:burger].id, quantity: 1 } ], order_type: "delivery", customer: { name: "Ayesha", phone: "03001112233", address: "12 Main Boulevard" } }
    expect(response).to have_http_status(:created), response.body
    json[:id]
  end

  def denied!
    expect(response).to have_http_status(:forbidden), response.body
    expect(json[:error][:code]).to eq("permission.denied")
  end

  it "cannot read the queue, accept or reject an order, or handle a table request" do
    expect(within(biz) { cook.can?("kitchen.view") && !cook.can?("orders.create") }).to be true
    id = online_order!
    get "/api/v1/qr_orders", headers: cook_headers
    denied!
    expect(response.body).not_to include("Main Boulevard")
    get "/api/v1/qr_orders/requests", headers: cook_headers
    denied!
    get "/api/v1/qr_orders/#{id}", headers: cook_headers
    denied!
    api_post "/api/v1/qr_orders/#{id}/accept", {}, headers: cook_headers
    denied!
    api_post "/api/v1/qr_orders/#{id}/reject", { reason: "no" }, headers: cook_headers
    denied!
    expect(within(biz) { Order.find(id).slice(:status, :qr_status) }).to eq("status" => "draft", "qr_status" => "pending")
    # The kitchen display itself still opens for the cook.
    get "/api/v1/kitchen/orders", headers: cook_headers
    expect(response).to have_http_status(:ok), response.body
  end

  it "still serves the waiter and the cashier, who take orders" do
    id = online_order!
    waiter = add_member!(biz, "waiter", pin: "2222")
    get "/api/v1/qr_orders", headers: auth_headers(waiter, app: "pos")
    expect(response).to have_http_status(:ok), response.body
    expect(json[:data].map { |r| r[:id] }).to eq([ id ])
    cashier = add_member!(biz, "cashier", pin: "1111")
    api_post "/api/v1/qr_orders/#{id}/accept", {}, headers: auth_headers(cashier, app: "pos")
    expect(response).to have_http_status(:ok), response.body
  end

  it "gives one order in full, waiting and after it was answered" do
    id = online_order!
    cashier = auth_headers(add_member!(biz, "cashier", pin: "1111"), app: "pos")
    get "/api/v1/qr_orders/#{id}", headers: cashier
    expect(response).to have_http_status(:ok), response.body
    expect(json).to include(id: id, qr_status: "pending", guest_name: "Ayesha", guest_phone: "+923001112233")
    expect(json[:address_text]).to include("12 Main Boulevard")
    get "/api/v1/qr_orders", headers: cashier
    expect(json[:data].first).to include(guest_phone: "+923001112233")
    get "/api/v1/qr_orders/#{id}", headers: cashier
    expect(json[:waiting_item_ids]).to eq(json[:items].map { |i| i[:id] })
    api_post "/api/v1/qr_orders/#{id}/accept", {}, headers: cashier
    get "/api/v1/qr_orders/#{id}", headers: cashier
    expect(json).to include(qr_status: "accepted", waiting_item_ids: [])
  end

  it "does not stream the till's live order feed to a kitchen-only session" do
    principal = lambda do |member|
      ApplicationCable::Connection.resolve(typ: "access", business_id: biz.id, device_id: nil, membership_id: member.id, branch_id: branch.id, app: "admin")
    end
    expect(OrdersChannel.allowed?(principal.call(cook))).to be false
    expect(OrdersChannel.allowed?(principal.call(add_member!(biz, "waiter", pin: "2222")))).to be true
    expect(KitchenChannel.allowed?(principal.call(cook))).to be true # the kitchen display's own nudge
  end
end
