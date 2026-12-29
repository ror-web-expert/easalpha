require "rails_helper"

# 29 Dec 2026 review (sync-offline-till-6): an online save that reached the server while its answer was lost leaves the
# till holding the order as its own, with a queued order record. What the cashier did to the order after that (a
# burger added, a payment for both) rode on that record, and the server, finding the order, took only the payments:
# the burger was on no order and Rs 522 of the Rs 615 paid was booked as change. The record's lines now go on the
# order first, when the record is newer than the order.
RSpec.describe "Sync push: an order record that finds its order on the server", type: :request do
  let!(:owner) { signup_business(whole_rupees: true) }
  let(:biz) { owner.business }
  let!(:m) { build_menu!(biz) }
  let(:device) { within(biz) { Device.create!(branch: Branch.first, name: "Till", kind: "till", paired_at: Time.current, code: "T5") } }
  let(:cashier) { add_member!(biz, "cashier", pin: "1111") }
  let!(:manager) { add_member!(biz, "manager", pin: "9999") }
  let(:pos) { auth_headers(cashier, app: "pos", device: device) }
  let(:order_id) { SecureRandom.uuid }
  let(:chai_line) { SecureRandom.uuid }
  let(:burger_line) { SecureRandom.uuid }
  let(:at) { Time.current.iso8601 }

  before { within(biz) { PaymentMethod.seed_defaults!(biz) unless PaymentMethod.exists? } }

  def push(record)
    api_post("/api/v1/sync/push", { records: [ record ] }, headers: pos)
    expect(response).to have_http_status(:ok), response.body
    json[:results].first
  end

  def chai(quantity = 1) = { id: chai_line, product_id: m[:chai].id, quantity: quantity, notes: nil }
  def burger(quantity = 1) = { id: burger_line, product_id: m[:burger].id, quantity: quantity, notes: nil }
  def cash(amount) = { id: SecureRandom.uuid, method_code: "cash", amount_minor: amount, tendered_minor: amount, client_created_at: at }

  # The online save whose answer the till never got: the order is on the server, sent to the kitchen.
  def saved_online!(lines)
    api_post "/api/v1/orders", { id: order_id, order_type: "dine_in", source: "till", client_created_at: at, place: true, lines: lines }, headers: pos
    expect(response).to have_http_status(:created).or(have_http_status(:ok)), response.body
  end

  # The record the till queued for that order, as it is when the connection returns.
  def order_record(lines:, payments: [], **payload)
    { type: "order", id: order_id, membership_id: cashier.id,
      payload: { order_type: "dine_in", source: "till", till_serial: "T5-001", client_created_at: at, status: "placed", lines: lines, payments: payments, tip_minor: 0 }.merge(payload) }
  end

  def order = within(biz) { Order.includes(:items).find(order_id) }
  def live = order.items.reject(&:cancelled?).map { |i| [ i.name_snapshot, i.quantity.to_i ] }.sort
  def payments = within(biz) { Payment.where(order_id: order_id).order(:created_at).pluck(:amount_minor, :change_minor) }

  context "from a till that does not number its records (the build live before this fix)" do
    it "puts the burger added after the lost answer on the order, so the payment covers both" do
      saved_online!([ chai ])
      expect(order.total_minor).to eq(9_300)

      result = push(order_record(lines: [ chai, burger ], payments: [ cash(61_500) ]))
      expect(result).to include(status: "accepted")
      expect(live).to eq([ [ "Chai", 1 ], [ "Zinger Burger", 1 ] ])
      expect(order.total_minor).to eq(61_500)
      expect(order.payment_status).to eq("paid")
      expect(payments).to eq([ [ 61_500, 0 ] ])
      expect(within(biz) { KitchenTicket.where(order_id: order_id).order(:created_at).pluck(:kind) }).to eq(%w[new changed])

      # Sent once more (the answer lost again): nothing is added twice.
      expect(push(order_record(lines: [ chai, burger ], payments: [ cash(61_500) ]))).to include(status: "duplicate")
      expect(within(biz) { OrderItem.where(order_id: order_id).count }).to eq(2)
    end

    it "leaves the order alone when the record brings no line it never had: a Try again does not undo later work" do
      expect(push(order_record(lines: [ chai ]))).to include(status: "accepted")
      id = order.items.first.id
      # Changed on the server since: two chai, and a burger from the waiter's tablet.
      api_patch "/api/v1/orders/#{order_id}", { order_type: "dine_in", lines: [ { id: id, product_id: m[:chai].id, quantity: 2 }, { product_id: m[:burger].id, quantity: 1 } ] }, headers: pos
      expect(response).to have_http_status(:ok), response.body

      expect(push(order_record(lines: [ chai ]))).to include(status: "duplicate")
      expect(live).to eq([ [ "Chai", 2 ], [ "Zinger Burger", 1 ] ])
      expect(within(biz) { OrderItem.where(order_id: order_id, status: "cancelled").count }).to eq(0)
    end

    it "cancels nothing the record leaves out: it cannot say what the cashier took off" do
      saved_online!([ chai, burger ])
      late = SecureRandom.uuid
      expect(push(order_record(lines: [ chai, { id: late, product_id: m[:chai].id, quantity: 1, notes: "No sugar" } ]))).to include(status: "accepted")
      expect(live).to eq([ [ "Chai", 1 ], [ "Chai", 1 ], [ "Zinger Burger", 1 ] ])
    end

    it "refuses the record, for the Attention page, when the order can no longer be changed" do
      saved_online!([ chai ])
      api_post "/api/v1/orders/#{order_id}/payments", { payments: [ cash(9_300) ] }, headers: pos
      expect(order.status).to eq("paid")

      result = push(order_record(lines: [ chai, burger ], payments: [ cash(61_500) ]))
      expect(result).to include(status: "rejected", code: "order.not_editable")
      expect(live).to eq([ [ "Chai", 1 ] ])
      expect(payments).to eq([ [ 9_300, 0 ] ])
    end

    it "voids an order the cashier cancelled on the till after the lost answer" do
      saved_online!([ chai ])
      record = order_record(lines: [ chai ], status: "voided", voided: true, void_reason: "Rung up twice")
      expect(push(record)).to include(status: "rejected", code: "approval.required") # the cashier may not void alone
      expect(order.status).to eq("placed")
      result = push(record.merge(approver_pin: "9999", approval_codes: [ "orders.void" ]))
      expect(result).to include(status: "accepted")
      expect(order.status).to eq("voided")
      expect(order.void_reason).to eq("Rung up twice")
    end
  end

  context "from a till that numbers each version of the record (client_seq) and lists the lines taken off" do
    it "applies a raised quantity and a removed line once, and a repeat is a duplicate" do
      saved_online!([ chai, burger ])
      record = order_record(lines: [ chai(2) ], removed_line_ids: [ burger_line ], client_seq: 1_767_000_000_001, payments: [ cash(18_600) ])

      expect(push(record)).to include(status: "accepted")
      expect(live).to eq([ [ "Chai", 2 ] ])
      expect(order.total_minor).to eq(18_600)
      expect(order.payment_status).to eq("paid")
      expect(payments).to eq([ [ 18_600, 0 ] ])

      expect(push(record)).to include(status: "duplicate")
      expect(live).to eq([ [ "Chai", 2 ] ])
      expect(within(biz) { OrderItem.where(order_id: order_id).count }).to eq(2)
    end

    it "takes a version it has seen as the order's own: sent again after later work, it changes nothing" do
      record = order_record(lines: [ chai ], client_seq: 1_767_000_000_010)
      expect(push(record)).to include(status: "accepted")
      id = order.items.first.id
      api_patch "/api/v1/orders/#{order_id}", { order_type: "dine_in", lines: [ { id: id, product_id: m[:chai].id, quantity: 3 } ] }, headers: pos
      expect(response).to have_http_status(:ok), response.body

      expect(push(record)).to include(status: "duplicate")
      expect(live).to eq([ [ "Chai", 3 ] ])

      # The next version (the cashier added a burger while the first push was out) is applied.
      newer = order_record(lines: [ chai(3), burger ], client_seq: 1_767_000_000_011)
      expect(push(newer)).to include(status: "accepted")
      expect(live).to eq([ [ "Chai", 3 ], [ "Zinger Burger", 1 ] ])
    end

    it "keeps nothing of a refused version, so Try again with the manager's PIN applies it" do
      saved_online!([ chai ])
      pricey = burger.merge(price_override_minor: 30_000)
      record = order_record(lines: [ chai, pricey ], client_seq: 1_767_000_000_020)
      expect(push(record)).to include(status: "rejected", code: "approval.required")
      expect(live).to eq([ [ "Chai", 1 ] ])

      expect(push(record.merge(approver_pin: "9999", approval_codes: [ "prices.override" ]))).to include(status: "accepted")
      expect(live).to eq([ [ "Chai", 1 ], [ "Zinger Burger", 1 ] ])
    end
  end
end
