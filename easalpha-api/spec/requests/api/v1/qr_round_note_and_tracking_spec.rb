require "rails_helper"

# 29 Dec 2026 review. online-delivery-guests-6: the "Note for the kitchen" a guest types with a round on a table's
# open order was thrown away (only a table's first order kept its note). online-delivery-guests-7: a guest whose round
# went onto an order a waiter opened at the till got no tracking token, so the page read "We could not find that order"
# right after a successful order.
RSpec.describe "QR ordering: a round's note and its tracking", type: :request do
  let!(:owner) { signup_business }
  let(:biz) { owner.business }
  let!(:m) { build_menu!(biz, with_tax: false) }
  let(:headers) { auth_headers(owner) }
  let(:branch) { within(biz) { Branch.first } }
  let(:table) { within(biz) { DiningTable.create!(branch: branch, code: "T4", seats: 4) } }

  before { within(biz) { PaymentMethod.seed_defaults!(biz) unless PaymentMethod.exists? } }

  def qr!(cashier_accept:) = api_patch("/api/v1/branches/#{branch.id}", { qr_settings: { enabled: true, cashier_accept: cashier_accept, guest_name: false } }, headers: headers)

  def submit(lines, notes: nil, client_id: SecureRandom.uuid)
    api_post "/api/v1/qr/#{table.qr_token}/orders", { client_id: client_id, notes: notes, lines: lines }.compact
    expect(response).to have_http_status(:created), response.body
    json
  end

  def till_order!
    api_post "/api/v1/orders", { order_type: "dine_in", table_id: table.id, lines: [ { product_id: m[:burger].id } ], place: true }, headers: headers
    expect(response).to have_http_status(:created), response.body
    json
  end

  def line_notes(order_id) = within(biz) { Order.find(order_id).items.order(:sort_order).map { |i| [ i.name_snapshot, i.notes ] } }

  describe "the note for the kitchen" do
    it "goes on the lines of a second round, so the kitchen card and the changed ticket carry it" do
      qr!(cashier_accept: false)
      first = submit([ { product_id: m[:chai].id, quantity: 1 } ], notes: "Extra plates")
      second = submit([ { product_id: m[:burger].id, quantity: 1 }, { product_id: m[:chai].id, quantity: 1, notes: "No sugar" } ], notes: "Peanut allergy: no nuts")
      expect(second[:id]).to eq(first[:id])

      # The first round's note stays the order's; the second round's is on its own lines, after a line's own note.
      expect(within(biz) { Order.find(first[:id]).notes }).to eq("Extra plates")
      expect(line_notes(first[:id])).to eq([ [ "Chai", nil ], [ "Zinger Burger", "Peanut allergy: no nuts" ], [ "Chai", "No sugar. Peanut allergy: no nuts" ] ])
      changed = within(biz) { KitchenTicket.where(order_id: first[:id], kind: "changed").flat_map { |t| t.lines.map { |l| [ l["name"], l["notes"] ] } } }
      expect(changed).to contain_exactly([ "Zinger Burger", "Peanut allergy: no nuts" ], [ "Chai", "No sugar. Peanut allergy: no nuts" ])

      get "/api/v1/kitchen/orders", headers: headers
      card = json[:data].find { |o| o[:id] == first[:id] }
      expect(card[:items].map { |i| i[:notes] }).to include("Peanut allergy: no nuts")
    end

    it "is kept on a round that goes onto an order a waiter opened at the till, and leaves with the round when the cashier rejects it" do
      qr!(cashier_accept: true)
      till = till_order!
      round = submit([ { product_id: m[:chai].id, quantity: 2 } ], notes: "Peanut allergy: no nuts")
      expect(round[:id]).to eq(till[:id])
      expect(line_notes(till[:id])).to eq([ [ "Zinger Burger", nil ], [ "Chai", "Peanut allergy: no nuts" ] ])
      expect(within(biz) { Order.find(till[:id]).notes }).to be_nil # the waiter's order keeps its own notes

      api_post "/api/v1/qr_orders/#{till[:id]}/reject", { reason: "no chai" }, headers: headers
      expect(response).to have_http_status(:ok), response.body
      expect(within(biz) { Order.find(till[:id]).active_items.map { |i| [ i.name_snapshot, i.notes ] } }).to eq([ [ "Zinger Burger", nil ] ])
    end

    it "adds nothing to a round sent without a note, and a repeated submit adds the note once" do
      qr!(cashier_accept: false)
      first = submit([ { product_id: m[:chai].id, quantity: 1 } ])
      submit([ { product_id: m[:burger].id, quantity: 1, notes: "Well done" } ])
      key = SecureRandom.uuid
      2.times { submit([ { product_id: m[:chai].id, quantity: 1 } ], notes: "Extra cups", client_id: key) }
      expect(line_notes(first[:id])).to eq([ [ "Chai", nil ], [ "Zinger Burger", "Well done" ], [ "Chai", "Extra cups" ] ])
    end
  end

  describe "tracking" do
    def track(order) = get("/api/v1/qr/#{table.qr_token}/orders/#{order[:id]}", params: { guest_token: order[:guest_token] })

    it "gives a guest whose round goes onto a waiter's till order a token the tracking view accepts" do
      qr!(cashier_accept: false)
      till = till_order!
      round = submit([ { product_id: m[:chai].id, quantity: 2 } ])
      expect(round[:id]).to eq(till[:id])
      expect(round[:guest_token]).to be_present
      track(round)
      expect(response).to have_http_status(:ok), response.body
      expect(json[:items].map { |i| i[:name] }).to contain_exactly("Zinger Burger", "Chai")

      # The next guest at the table gets the same token; a wrong or missing one is still refused.
      again = submit([ { product_id: m[:chai].id, quantity: 1 } ])
      expect(again[:guest_token]).to eq(round[:guest_token])
      get "/api/v1/qr/#{table.qr_token}/orders/#{till[:id]}", params: { guest_token: "wrong" }
      expect(response).to have_http_status(:not_found)
      get "/api/v1/qr/#{table.qr_token}/orders/#{till[:id]}"
      expect(response).to have_http_status(:not_found)
    end

    it "gives the token when the round waits for the cashier too, and a till order no guest added to has none" do
      qr!(cashier_accept: true)
      till = till_order!
      expect(within(biz) { Order.find(till[:id]).qr_guest_token }).to be_nil
      get "/api/v1/qr/#{table.qr_token}/orders/#{till[:id]}", params: { guest_token: "" }
      expect(response).to have_http_status(:not_found)
      round = submit([ { product_id: m[:chai].id, quantity: 2 } ])
      expect(round[:qr_status]).to eq("pending")
      track(round)
      expect(response).to have_http_status(:ok), response.body
    end
  end
end
