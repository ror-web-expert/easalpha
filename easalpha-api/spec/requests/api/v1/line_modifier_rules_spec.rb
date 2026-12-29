require "rails_helper"

# Review of 29 Dec 2026 (online-delivery-guests-0, orders-payments-server-0): a line's extras were taken with any
# quantity and from any product, so a guest on the QR page or the storefront posted a Rs 450 burger with "Extra hot"
# at quantity -22 and got it for Rs 10, sent to the kitchen at that price; a cashier without prices.override did the
# same from the till. A guest's line quantity could also be a fraction or a huge number.
RSpec.describe "Extras and guest quantities on an order line", type: :request do
  let!(:owner) { signup_business }
  let(:biz) { owner.business }
  let!(:m) { build_menu!(biz) }
  let(:headers) { auth_headers(owner) }
  let(:branch) { within(biz) { Branch.first } }
  let(:table) { within(biz) { DiningTable.create!(branch: branch, code: "T4", seats: 4) } }
  let(:cashier) { add_member!(biz, "cashier", pin: "1111") }
  let(:device) { within(biz) { Device.create!(branch: Branch.first, name: "Till", kind: "till", paired_at: Time.current, code: "T7") } }
  let(:pos) { auth_headers(cashier, app: "pos", device: device) }

  before do
    within(biz) { PaymentMethod.seed_defaults!(biz) unless PaymentMethod.exists? }
    api_patch("/api/v1/branches/#{branch.id}", { qr_settings: { enabled: true, cashier_accept: false, guest_name: false } }, headers: headers)
  end

  def qr(lines) = api_post("/api/v1/qr/#{table.qr_token}/orders", { client_id: SecureRandom.uuid, lines: lines })
  def orders_count = within(biz) { Order.count }

  it "refuses a guest's extra with a negative, zero, fractional or huge quantity, and takes the plain one" do
    [ -22, 0, 0.5, 21, "abc" ].each do |q|
      qr([ { product_id: m[:burger].id, quantity: 1, modifiers: [ { modifier_id: m[:hot].id, quantity: q } ] } ])
      expect(response).to have_http_status(:unprocessable_content), "quantity #{q.inspect}: #{response.body}"
      expect(json[:error][:code]).to eq("modifier.quantity")
    end
    expect(orders_count).to eq(0)

    qr([ { product_id: m[:burger].id, quantity: 1, modifiers: [ { modifier_id: m[:hot].id } ] } ])
    expect(response).to have_http_status(:created), response.body
    within(biz) do
      item = Order.find(json[:id]).items.first
      expect(item.line_subtotal_minor).to eq(47_000) # Rs 450 and Rs 20 of Extra hot
      expect(item.modifiers.map { |x| [ x.name_snapshot, x.quantity.to_i ] }).to eq([ [ "Extra hot", 1 ] ])
    end
  end

  it "refuses an extra the product does not offer, one switched off, and one of an archived group" do
    qr([ { product_id: m[:chai].id, quantity: 1, modifiers: [ { modifier_id: m[:hot].id } ] } ]) # Chai has no extras
    expect(response).to have_http_status(:unprocessable_content), response.body
    expect(json[:error][:code]).to eq("modifier.unavailable")
    expect(json[:error][:message]).to include("Chai")

    within(biz) { m[:hot].update!(active: false) }
    qr([ { product_id: m[:burger].id, quantity: 1, modifiers: [ { modifier_id: m[:hot].id } ] } ])
    expect(json[:error][:code]).to eq("modifier.unavailable")

    within(biz) { m[:hot].update!(active: true); m[:spice].update!(archived_at: Time.current) }
    qr([ { product_id: m[:burger].id, quantity: 1, modifiers: [ { modifier_id: m[:hot].id } ] } ])
    expect(json[:error][:code]).to eq("modifier.unavailable")

    qr([ { product_id: m[:burger].id, quantity: 1, modifiers: [ { modifier_id: SecureRandom.uuid } ] } ])
    expect(json[:error][:code]).to eq("modifier.unavailable")
    expect(orders_count).to eq(0)
  end

  it "refuses a guest's line quantity that is not a whole number from 1 to 99, on the QR page and the storefront" do
    [ 0.001, 0.5, -1, 0, 100, 99_999_999_999, "two" ].each do |q|
      qr([ { product_id: m[:chai].id, quantity: q } ])
      expect(response).to have_http_status(:unprocessable_content), "quantity #{q.inspect}: #{response.body}"
      expect(json[:error][:code]).to eq("order.quantity")
    end
    within(biz) { cfg = WebsiteConfig.for_business!; cfg.update!(published: true, slug: "karachi-grill") }
    api_post "/api/v1/public/storefront/karachi-grill/orders", { lines: [ { product_id: m[:chai].id, quantity: 0.01 } ], order_type: "takeaway", customer: { name: "Ayesha", phone: "0300 1234567" } }
    expect(response).to have_http_status(:unprocessable_content), response.body
    expect(json[:error][:code]).to eq("order.quantity")
    api_post "/api/v1/public/storefront/karachi-grill/orders", { lines: [ { product_id: m[:burger].id, quantity: 1, modifiers: [ { modifier_id: m[:hot].id, quantity: -20 } ] } ], order_type: "takeaway", customer: { name: "Ayesha", phone: "0300 1234567" } }
    expect(response).to have_http_status(:unprocessable_content), response.body
    expect(json[:error][:code]).to eq("modifier.quantity")
    expect(orders_count).to eq(0)

    qr([ { product_id: m[:chai].id, quantity: 99 }, { product_id: m[:burger].id } ]) # no quantity is one
    expect(response).to have_http_status(:created), response.body
    within(biz) { expect(Order.find(json[:id]).items.map { |i| i.quantity.to_i }).to eq([ 99, 1 ]) }
  end

  it "refuses the same from the till: a cashier cannot lower a price with an extra" do
    api_post "/api/v1/orders", { order_type: "takeaway", lines: [ { product_id: m[:burger].id, quantity: 1, modifiers: [ { modifier_id: m[:hot].id, quantity: -22 } ] } ] }, headers: pos
    expect(response).to have_http_status(:unprocessable_content), response.body
    expect(json[:error][:code]).to eq("modifier.quantity")
    api_post "/api/v1/orders", { order_type: "takeaway", lines: [ { product_id: m[:chai].id, quantity: 1, modifiers: [ { modifier_id: m[:hot].id } ] } ] }, headers: pos
    expect(json[:error][:code]).to eq("modifier.unavailable")
    expect(orders_count).to eq(0)
    # The till still sells a weighed quantity (a scale label on any product) and two of an extra.
    api_post "/api/v1/orders", { order_type: "takeaway", lines: [ { product_id: m[:chai].id, quantity: 0.355 }, { product_id: m[:burger].id, quantity: 2, modifiers: [ { modifier_id: m[:hot].id, quantity: 2 } ] } ] }, headers: pos
    expect(response).to have_http_status(:created), response.body
    expect(json[:items].map { |i| i[:line_subtotal_minor] }).to eq([ 2_840, 98_000 ])
  end

  it "counts an extra that lowers the price once, and never lets the extras take a line below zero" do
    less = within(biz) { Modifier.create!(modifier_group: m[:spice], name: "No bun", price_minor: -5_000) }
    api_post "/api/v1/orders", { order_type: "takeaway", lines: [ { product_id: m[:burger].id, quantity: 1, modifiers: [ { modifier_id: less.id, quantity: 9 } ] } ] }, headers: pos
    expect(response).to have_http_status(:unprocessable_content), response.body
    expect(json[:error][:code]).to eq("modifier.quantity")
    api_post "/api/v1/orders", { order_type: "takeaway", lines: [ { product_id: m[:burger].id, quantity: 1, modifiers: [ { modifier_id: less.id } ] } ] }, headers: pos
    expect(response).to have_http_status(:created), response.body
    expect(json[:items].first[:line_subtotal_minor]).to eq(40_000)

    within(biz) { less.update!(price_minor: -50_000) } # more than the burger costs
    api_post "/api/v1/orders", { order_type: "takeaway", lines: [ { product_id: m[:burger].id, quantity: 1, modifiers: [ { modifier_id: less.id } ] } ] }, headers: pos
    expect(response).to have_http_status(:unprocessable_content), response.body
    expect(json[:error][:code]).to eq("modifier.below_zero")
  end
end
