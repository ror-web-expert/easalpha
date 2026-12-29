require "rails_helper"

# 29 Dec 2026 review (sync-offline-till-2): an order update queued offline cancelled every line of the order it did
# not carry. A till without a connection does not hold every line: it may know the order only from the Orders list
# (no lines), or hold lines read before a waiter's tablet added a round. "Add items" on such an order cancelled the
# waiter's 2 Zinger Burger and 2 Chai, sent the kitchen cancel tickets and took Rs 1,230 down to Rs 93. An update now
# cancels only the lines the till says the cashier took off (removed_line_ids); one from a till before the fix cancels
# as before unless it shows the till did not hold the lines.
RSpec.describe "Sync push: an offline order update and the lines the till did not hold", type: :request do
  let!(:owner) { signup_business(whole_rupees: true) }
  let(:biz) { owner.business }
  let!(:m) { build_menu!(biz) }
  let(:device) { within(biz) { Device.create!(branch: Branch.first, name: "Till", kind: "till", paired_at: Time.current, code: "T5") } }
  let(:tablet) { within(biz) { Device.create!(branch: Branch.first, name: "Tablet", kind: "tablet", paired_at: Time.current, code: "W1") } }
  let(:cashier) { add_member!(biz, "cashier", pin: "1111") }
  let(:waiter) { add_member!(biz, "waiter", pin: "2222") }
  let(:pos) { auth_headers(cashier, app: "pos", device: device) }
  let(:waiter_pos) { auth_headers(waiter, app: "pos", device: tablet) }
  let(:order_id) { SecureRandom.uuid }

  before { within(biz) { PaymentMethod.seed_defaults!(biz) unless PaymentMethod.exists? } }
  after { travel_back }

  def push(record)
    api_post("/api/v1/sync/push", { records: [ record ] }, headers: pos)
    expect(response).to have_http_status(:ok), response.body
    json[:results].first
  end

  # The waiter's order, from the tablet: 2 Zinger Burger and 2 Chai, Rs 1,230, sent to the kitchen.
  def waiters_order!
    api_post "/api/v1/orders", { id: order_id, order_type: "dine_in", source: "till", place: true,
                                 lines: [ { id: SecureRandom.uuid, product_id: m[:burger].id, quantity: 2 }, { id: SecureRandom.uuid, product_id: m[:chai].id, quantity: 2 } ] }, headers: waiter_pos
    expect(response).to have_http_status(:created).or(have_http_status(:ok)), response.body
    expect(json[:total_minor]).to eq(123_000)
    json[:items].to_h { |i| [ i[:name], i[:id] ] }
  end

  def update_record(lines, **payload)
    { type: "order_update", id: order_id, membership_id: cashier.id,
      payload: { order_type: "dine_in", lines: lines, client_seq: (Time.current.to_f * 1000).to_i, client_created_at: Time.current.iso8601 }.merge(payload) }
  end

  def order = within(biz) { Order.includes(:items).find(order_id) }
  def live = order.items.reject(&:cancelled?).map { |i| [ i.name_snapshot, i.quantity.to_i ] }.sort
  def cancelled = within(biz) { OrderItem.where(order_id: order_id, status: "cancelled").pluck(:name_snapshot).sort }
  def tickets = within(biz) { KitchenTicket.where(order_id: order_id).order(:created_at).pluck(:kind) }

  context "an update from a till before the fix (no removed_line_ids)" do
    it "adds its line and cancels nothing when it names none of the order's lines (the till knew the order from the list only)" do
      waiters_order!
      result = push(update_record([ { id: SecureRandom.uuid, product_id: m[:chai].id, quantity: 1, notes: nil } ]))
      expect(result).to include(status: "accepted")
      expect(live).to eq([ [ "Chai", 1 ], [ "Chai", 2 ], [ "Zinger Burger", 2 ] ])
      expect(cancelled).to eq([])
      expect(tickets).to eq(%w[new new changed]) # grill and drinks, then the added chai; the kitchen is told to stop nothing
      expect(order.total_minor).to eq(132_200) # Rs 1,060 + Rs 80, with 16% tax, to the whole rupee
    end

    it "keeps a line put on the order after the update was made, and still cancels the line the cashier took off" do
      ids = waiters_order!
      travel 2.minutes
      # Made on the till, offline: the cashier takes the chai off (the till holds both lines) and the update waits.
      queued = update_record([ { id: ids["Zinger Burger"], product_id: m[:burger].id, quantity: 2, notes: nil } ])
      travel 10.minutes # well past what a till's clock may be off by (Sync::Signature::CLOCK_SKEW)
      # Meanwhile the waiter adds a deal from the tablet.
      api_patch "/api/v1/orders/#{order_id}", { order_type: "dine_in", lines: [ { id: ids["Zinger Burger"], product_id: m[:burger].id, quantity: 2 }, { id: ids["Chai"], product_id: m[:chai].id, quantity: 2 },
                                                                                 { id: SecureRandom.uuid, deal_id: m[:deal].id, quantity: 1 } ] }, headers: waiter_pos
      expect(response).to have_http_status(:ok), response.body
      travel 1.minute

      expect(push(queued)).to include(status: "accepted")
      expect(live).to eq([ [ "Lunch Box", 1 ], [ "Zinger Burger", 2 ] ])
      expect(cancelled).to eq([ "Chai" ])
    end

    # 29 Dec 2026 check: "after the update was made" compares the till's clock with the server's. A till three minutes
    # slow stamped its update before the lines it had just read were created here, so the chai the cashier took off
    # stayed on the order: Rs 615 stored, Rs 522 charged on the till, Rs 93 left due. The till's clock is allowed to be
    # off by as much as a signature's is (Sync::Signature::CLOCK_SKEW).
    it "still cancels the line the cashier took off when the till's clock is a few minutes slow" do
      ids = waiters_order!
      travel 1.minute
      queued = update_record([ { id: ids["Zinger Burger"], product_id: m[:burger].id, quantity: 2, notes: nil } ], client_created_at: 3.minutes.ago.iso8601)
      expect(push(queued)).to include(status: "accepted")
      expect(live).to eq([ [ "Zinger Burger", 2 ] ])
      expect(cancelled).to eq([ "Chai" ])
      expect(order.total_minor).to eq(104_400)
    end
  end

  context "an update from a till since the fix (removed_line_ids)" do
    it "cancels the listed line only: a line the till did not hold stays, though it was on the order before the update was made" do
      ids = waiters_order!
      # The till read the order before the waiter added the deal; then it went offline.
      api_patch "/api/v1/orders/#{order_id}", { order_type: "dine_in", lines: [ { id: ids["Zinger Burger"], product_id: m[:burger].id, quantity: 2 }, { id: ids["Chai"], product_id: m[:chai].id, quantity: 2 },
                                                                                 { id: SecureRandom.uuid, deal_id: m[:deal].id, quantity: 1 } ] }, headers: waiter_pos
      travel 2.minutes
      # Offline, the cashier takes the chai off and adds one chai with a note.
      record = update_record([ { id: ids["Zinger Burger"], product_id: m[:burger].id, quantity: 2, notes: nil }, { id: SecureRandom.uuid, product_id: m[:chai].id, quantity: 1, notes: "No sugar" } ],
                             removed_line_ids: [ ids["Chai"] ])
      expect(push(record)).to include(status: "accepted")
      expect(live).to eq([ [ "Chai", 1 ], [ "Lunch Box", 1 ], [ "Zinger Burger", 2 ] ])
      expect(cancelled).to eq([ "Chai" ])
    end

    it "cancels nothing when the list is empty, whatever the update leaves out" do
      ids = waiters_order!
      record = update_record([ { id: ids["Chai"], product_id: m[:chai].id, quantity: 3, notes: nil } ], removed_line_ids: [])
      expect(push(record)).to include(status: "accepted")
      expect(live).to eq([ [ "Chai", 3 ], [ "Zinger Burger", 2 ] ])
      expect(cancelled).to eq([])
    end

    it "takes a line the till added itself off again by the till's own id for it" do
      ids = waiters_order!
      own = SecureRandom.uuid
      keep = [ { id: ids["Zinger Burger"], product_id: m[:burger].id, quantity: 2, notes: nil }, { id: ids["Chai"], product_id: m[:chai].id, quantity: 2, notes: nil } ]
      expect(push(update_record(keep + [ { id: own, product_id: m[:chai].id, quantity: 1, notes: "No sugar" } ], removed_line_ids: []))).to include(status: "accepted")
      expect(live).to eq([ [ "Chai", 1 ], [ "Chai", 2 ], [ "Zinger Burger", 2 ] ])
      travel 1.minute
      expect(push(update_record(keep, removed_line_ids: [ own ]))).to include(status: "accepted")
      expect(live).to eq([ [ "Chai", 2 ], [ "Zinger Burger", 2 ] ])
    end
  end

  it "leaves the online save as it was: a line the save does not carry is cancelled" do
    ids = waiters_order!
    api_patch "/api/v1/orders/#{order_id}", { order_type: "dine_in", lines: [ { id: ids["Zinger Burger"], product_id: m[:burger].id, quantity: 2 } ] }, headers: pos
    expect(response).to have_http_status(:ok), response.body
    expect(live).to eq([ [ "Zinger Burger", 2 ] ])
    expect(cancelled).to eq([ "Chai" ])
  end
end
