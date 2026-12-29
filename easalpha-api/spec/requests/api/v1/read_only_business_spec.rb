require "rails_helper"

# 29 Dec 2026 review: the read-only guard was a line each controller had to remember, and about a dozen that write
# never had it, so a business whose subscription had lapsed could still change its set-up data; the public site, a
# table's QR code and the Foodpanda webhook still took orders that no cashier could accept. Every write is now
# refused unless it is on the short list in Api::V1::BaseController::READ_ONLY_OPEN.
RSpec.describe "A read-only business", type: :request do
  let!(:owner) { signup_business }
  let(:biz) { owner.business }
  let(:headers) { auth_headers(owner) }
  let(:branch) { within(biz) { Branch.first } }

  def lapse! = biz.update!(status: "read_only", read_only_at: Time.current)

  def refused?
    response.status == 403 && json.dig(:error, :code) == "business.read_only"
  end

  it "cannot change its set-up data" do
    within(biz) { PaymentMethod.seed_defaults!(biz) unless PaymentMethod.exists? }
    counts = -> { within(biz) { [ PaymentMethod, CustomerGroup, Station, DeliveryZone, StockSection, Unit, Overhead ].to_h { |m| [ m.name, m.count ] } } }
    before = counts.call
    lapse!
    { "/api/v1/payment_methods" => { code: "probe", name: "Probe", kind: "custom" }, "/api/v1/customer_groups" => { name: "VIP" }, "/api/v1/stations" => { name: "Fryer" },
      "/api/v1/delivery_zones" => { name: "Zone 1", fee_minor: 10_000 }, "/api/v1/stock_sections" => { name: "Dry store" }, "/api/v1/units" => { code: "crate", name: "Crate" },
      "/api/v1/overheads" => { name: "Rent", amount_minor: 100_000 } }.each do |path, body|
      api_post path, body, headers: headers
      expect(refused?).to be(true), "POST #{path} answered #{response.status} #{response.body[0, 120]}"
    end
    expect(counts.call).to eq(before)
    get "/api/v1/stations", headers: headers
    expect(response).to have_http_status(:ok) # it can still look
  end

  # Every write route of the signed-in API, asked as the owner with made-up ids. The guard runs before anything else,
  # so a refused one answers 403 business.read_only whatever it was sent. A new controller that writes is refused
  # without having to remember a line; one that a lapsed business must still reach has to be named in READ_ONLY_OPEN.
  it "is refused every write except the short list it may still do" do
    lapse!
    open = Api::V1::BaseController::READ_ONLY_OPEN
    routes = Rails.application.routes.routes.filter_map do |r|
      path = r.defaults[:controller].to_s
      klass = "#{path}_controller".camelize.safe_constantize
      next if r.verb.blank? || r.verb == "GET" || !path.start_with?("api/v1/") || path.start_with?("api/v1/super/") || klass.nil? || !(klass < Api::V1::BaseController)
      name = path.delete_prefix("api/v1/")
      next if open[name] == :all || Array(open[name]).include?(r.defaults[:action])
      [ r.verb, r.path.spec.to_s.sub("(.:format)", "").gsub(/:\w+/, SecureRandom.uuid), "#{name}##{r.defaults[:action]}" ]
    end
    expect(routes.size).to be > 300
    let_through = routes.reject do |verb, path, _|
      process(verb.downcase.to_sym, path, params: "{}", headers: headers)
      refused?
    rescue StandardError
      false # it ran far enough to break on the made-up request: not refused
    end
    expect(let_through.map(&:last)).to eq([])
  end

  it "can still sign in, pay, take a person's or a till's access away and clear its alerts" do
    cashier = add_member!(biz, "cashier", pin: "4821")
    till = within(biz) { Device.create!(branch: branch, name: "Till 1", kind: "till", paired_at: Time.current) }
    note = within(biz) { Notification.create!(kind: "low_stock", title: "Chicken is at its minimum") }
    lapse!
    api_post "/api/v1/auth/login", { email: owner.user.email, password: "password123" }
    expect(response).to have_http_status(:ok), response.body
    api_post "/api/v1/devices/pin_login", { pin: "4821" }, headers: device_headers(till)
    expect(response).to have_http_status(:ok), response.body
    api_post "/api/v1/devices/heartbeat", {}, headers: device_headers(till)
    expect(json).to include(read_only: true)
    api_post "/api/v1/notifications/#{note.id}/read", {}, headers: headers
    expect(response).to have_http_status(:ok), response.body
    api_post "/api/v1/staff/#{cashier.id}/deactivate", {}, headers: headers
    expect(response).to have_http_status(:ok), response.body
    delete "/api/v1/devices/#{till.id}", headers: headers
    expect(response.status).to be < 300
    api_post "/api/v1/billing/choose_plan", { plan_code: "pro", cycle: "monthly" }, headers: headers
    expect(response).to have_http_status(:created), response.body
  end

  describe "and orders from outside" do
    let!(:m) { build_menu!(biz) }
    let(:table) { within(biz) { DiningTable.create!(branch: branch, code: "T4", seats: 4) } }
    let(:guest) { { name: "Guest", phone: "0300 1234567" } }

    def panda(secret, event, id)
      payload = { event: event, order: { id: id, customer: { name: "Zain", phone: "03004445566" }, address: { text: "House 5" }, items: [ { name: "Zinger Burger", quantity: 1 } ] } }.to_json
      post "/api/v1/webhooks/foodpanda/#{biz.slug}", params: payload, headers: { "Content-Type" => "application/json", "X-Signature" => "sha256=" + OpenSSL::HMAC.hexdigest("SHA256", secret, payload) }
    end

    it "are not taken by the public site, a table's QR code or Foodpanda, so no guest waits for a cashier who cannot accept" do
      within(biz) { WebsiteConfig.for_business!.update!(published: true, slug: "karachi-grill") }
      api_patch "/api/v1/branches/#{branch.id}", { qr_settings: { enabled: true, cashier_accept: true, guest_name: false } }, headers: headers
      api_patch "/api/v1/integrations/foodpanda", { enabled: true, secret: "rotate" }, headers: headers
      secret = json[:secret_plain]
      # While the subscription runs, all three take an order.
      api_post "/api/v1/public/storefront/karachi-grill/orders", { order_type: "takeaway", customer: guest, lines: [ { product_id: m[:burger].id, quantity: 1 } ], client_id: SecureRandom.uuid }
      expect(response).to have_http_status(:created), response.body
      get "/api/v1/qr/#{table.qr_token}"
      expect(json[:ordering]).to be(true)
      panda(secret, "order.new", "FP-1")
      expect(response).to have_http_status(:ok), response.body
      taken = json[:order_id]
      rows = -> { within(biz) { [ Order.count, Customer.count, AggregatorEvent.count ] } }
      before = rows.call

      lapse!
      api_post "/api/v1/public/storefront/karachi-grill/orders", { order_type: "takeaway", customer: guest.merge(phone: "0300 7654321"), lines: [ { product_id: m[:burger].id, quantity: 1 } ], client_id: SecureRandom.uuid }
      expect([ response.status, json.dig(:error, :code) ]).to eq([ 409, "online.closed" ]), response.body
      api_post "/api/v1/qr/#{table.qr_token}/orders", { client_id: SecureRandom.uuid, lines: [ { product_id: m[:chai].id, quantity: 1 } ] }
      expect([ response.status, json.dig(:error, :code) ]).to eq([ 409, "qr.disabled" ]), response.body
      get "/api/v1/qr/#{table.qr_token}"
      expect(json).to include(ordering: false, message: "Ordering is not available right now. Please ask a waiter.")
      panda(secret, "order.new", "FP-2")
      expect([ response.status, json.dig(:error, :code) ]).to eq([ 403, "business.read_only" ]), response.body
      expect(rows.call).to eq(before)

      # Foodpanda calling off an order it sent before still closes that order: the books say what happened.
      panda(secret, "order.cancelled", "FP-1")
      expect(response).to have_http_status(:ok), response.body
      expect(within(biz) { Order.find(taken).status }).to eq("voided")
    end
  end
end
