require "rails_helper"

# Export CSV on the Orders screen. 29 Dec 2026 review: the file took the date range only, so with Type = Delivery and
# Status = Cancelled on screen (6 rows) it still held every order of the range (900). The export now takes the
# screen's filters and applies them exactly as GET /orders does.
RSpec.describe "Orders export with the Orders screen's filters", type: :request do
  let!(:owner) { signup_business }
  let(:biz) { owner.business }
  let!(:m) { build_menu!(biz) }
  let(:day) { today_for(biz) }
  def headers = auth_headers(owner)

  before { within(biz) { PaymentMethod.seed_defaults!(biz) unless PaymentMethod.exists? } }

  def order!(**extra)
    api_post "/api/v1/orders", { order_type: "takeaway", lines: [ { product_id: m[:burger].id } ], place: true }.merge(extra), headers: headers
    expect(response).to have_http_status(:created), response.body
    json
  end

  def pay!(order, method)
    api_post "/api/v1/orders/#{order[:id]}/payments", { payments: [ { method_code: method, amount_minor: order[:total_minor], reference: ("SLIP-1" if method == "card") }.compact ] }, headers: headers
    expect(response).to have_http_status(:created), response.body
  end

  # The serials the Orders screen lists for these filters, and the serials in the file for the same filters.
  def on_screen(filters)
    get "/api/v1/orders", params: { from: day, to: day, limit: 100 }.merge(filters), headers: headers
    expect(response).to have_http_status(:ok), response.body[0, 200]
    json[:data].map { |o| o[:serial] }
  end

  def in_file(filters)
    get "/api/v1/exports/orders", params: { from: day, to: day }.merge(filters), headers: headers
    expect(response).to have_http_status(:ok), response.body[0, 200]
    CSV.parse(response.body, headers: true).map { |row| row["serial"]&.to_i }
  end

  it "holds the rows the screen shows for each filter, and every order of the range with none" do
    cash = order!(guest_name: "Ayesha Khan")
    pay!(cash, "cash")
    card = order!(order_type: "walk_in", guest_name: "Bilal Ahmed")
    pay!(card, "card")
    cancelled = order!(order_type: "walk_in", guest_name: "Called off")
    api_post "/api/v1/orders/#{cancelled[:id]}/void", { reason: "Customer cancelled" }, headers: headers
    expect(response).to have_http_status(:ok), response.body
    open_order = order!(guest_name: "Still open")
    api_post "/api/v1/orders", { order_type: "takeaway", lines: [ { product_id: m[:chai].id } ] }, headers: headers # a draft, never placed
    serial = ->(o) { o[:serial] }

    expect(in_file({})).to match_array(on_screen({})) # as before: everything in the range, the draft too
    expect(in_file({}).size).to eq(5)
    {
      { status: "cancelled" } => [ serial[cancelled] ],
      { order_type: "walk_in" } => [ serial[card], serial[cancelled] ],
      { order_type: "walk_in", status: "cancelled" } => [ serial[cancelled] ],
      { payment_method: "card" } => [ serial[card] ],
      { payment_status: "unpaid" } => on_screen({ payment_status: "unpaid" }),
      { status: "open" } => on_screen({ status: "open" }),
      { source: "till", order_type: "takeaway", payment_status: "unpaid" } => [ serial[open_order], nil ],
      { q: "ayesha" } => [ serial[cash] ],
      { q: serial[card].to_s } => [ serial[card] ],
      { source: "online" } => []
    }.each do |filters, expected|
      expect(on_screen(filters)).to match_array(expected), "screen #{filters}: #{on_screen(filters)}"
      expect(in_file(filters)).to match_array(expected), "file #{filters}: #{in_file(filters)}"
    end
  end

  it "keeps the file in day and serial order with a search that joins other tables" do
    3.times { |i| order!(guest_name: "Office lunch #{i}") }
    expect(in_file({ q: "office" })).to eq([ 1, 2, 3 ])
  end
end
