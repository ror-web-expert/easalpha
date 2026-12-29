require "rails_helper"

# 29 Dec 2026 review (sync-offline-till-7): an order part paid offline and then cancelled on the till, before it
# synced, was stored voided with its payments thrown away: no payment, no refund, and a drawer Rs 500 out. The same
# cancel online is refused ("A paid order is refunded, not voided"). The replay now records the payments and refuses
# the cancel, for the Attention page; once the money has gone back, Try again voids the order.
RSpec.describe "Sync push: an order cancelled on the till after a payment", type: :request do
  let!(:owner) { signup_business(whole_rupees: true) }
  let(:biz) { owner.business }
  let!(:m) { build_menu!(biz) }
  let(:device) { within(biz) { Device.create!(branch: Branch.first, name: "Till", kind: "till", paired_at: Time.current, code: "T5") } }
  let(:cashier) { add_member!(biz, "cashier", pin: "1111") }
  let!(:manager) { add_member!(biz, "manager", pin: "9999") }
  let(:pos) { auth_headers(cashier, app: "pos", device: device) }
  let(:order_id) { SecureRandom.uuid }
  let(:payment_id) { SecureRandom.uuid }
  let(:line_id) { SecureRandom.uuid }

  before { within(biz) { PaymentMethod.seed_defaults!(biz) unless PaymentMethod.exists? } }

  def push(record)
    api_post("/api/v1/sync/push", { records: [ record ] }, headers: pos)
    expect(response).to have_http_status(:ok), response.body
    json[:results].first
  end

  # What the till has queued: 2 Zinger Burger (Rs 1,044), Rs 500 cash taken, then Cancel (voided, its payments kept).
  def cancelled_order(payments: [ { id: payment_id, method_code: "cash", amount_minor: 50_000, tendered_minor: 50_000, client_created_at: 4.minutes.ago.iso8601 } ], **extra)
    { type: "order", id: order_id, membership_id: cashier.id,
      payload: { order_type: "takeaway", source: "till", till_serial: "T5-002", client_created_at: 5.minutes.ago.iso8601, status: "voided", voided: true, void_reason: "Customer left",
                 lines: [ { id: line_id, product_id: m[:burger].id, quantity: 2, notes: nil } ], payments: payments, tip_minor: 0 } }.merge(extra)
  end

  def order = within(biz) { Order.find(order_id) }
  def open_refusals = within(biz) { SyncRejection.open.where(record_id: order_id).pluck(:code) }

  it "records the payment and refuses the cancel, as the online cancel of a part-paid order is refused" do
    result = push(cancelled_order(approver_pin: "9999", approval_codes: [ "orders.void" ]))
    expect(result).to include(status: "rejected", code: "order.paid")
    expect(result[:message]).to include("Rs 500", "refund the payment")

    expect(order.status).to eq("placed")
    expect(order.paid_minor).to eq(50_000)
    within(biz) do
      expect(Payment.where(order_id: order_id).pluck(:id, :amount_minor, :status)).to eq([ [ payment_id, 50_000, "captured" ] ])
      expect(Void.where(order_id: order_id)).to be_empty
    end
    expect(open_refusals).to eq([ "order.paid" ])
  end

  it "voids the order on Try again once the money has gone back, and records nothing twice" do
    push(cancelled_order(approver_pin: "9999", approval_codes: [ "orders.void" ]))
    # Sent again while the money is still held: refused again, the payment not taken twice.
    expect(push(cancelled_order(approver_pin: "9999", approval_codes: [ "orders.void" ]))).to include(status: "rejected", code: "order.paid")
    expect(within(biz) { Payment.where(order_id: order_id).count }).to eq(1)

    api_post "/api/v1/orders/#{order_id}/refunds", { amount_minor: 50_000, method_code: "cash", reason: "Customer left", approver_pin: "9999" }, headers: pos
    expect(response).to have_http_status(:created).or(have_http_status(:ok)), response.body

    expect(push(cancelled_order(approver_pin: "9999", approval_codes: [ "orders.void" ]))).to include(status: "accepted")
    expect(order.status).to eq("voided")
    expect(order.void_reason).to eq("Customer left")
    within(biz) do
      expect(Payment.where(order_id: order_id).count).to eq(1)
      expect(Refund.where(order_id: order_id).sum(:amount_minor)).to eq(50_000)
    end
    expect(open_refusals).to be_empty
    expect(push(cancelled_order(approver_pin: "9999", approval_codes: [ "orders.void" ]))).to include(status: "duplicate")
  end

  it "asks nobody for a PIN to void an order that holds money: the refusal says what to do instead" do
    result = push(cancelled_order) # no manager PIN on the record
    expect(result).to include(status: "rejected", code: "order.paid")
    expect(within(biz) { Payment.where(order_id: order_id).count }).to eq(1)
  end

  # 29 Dec 2026 check: the record was sent to the kitchen before its cancel was refused, so the kitchen display showed
  # two burgers for a customer who had left, until somebody refunded and voided the order.
  it "does not send a record cancelled on the till to the kitchen, whether the cancel is refused or not" do
    expect(push(cancelled_order)).to include(status: "rejected", code: "order.paid")
    expect(order.status).to eq("placed") # still open, with its serial, for the refund and the void
    expect(order.serial).to be_present
    expect(within(biz) { KitchenTicket.where(order_id: order_id).pluck(:kind) }).to eq([])
    expect(within(biz) { OrderItem.where(order_id: order_id, status: %w[pending sent preparing ready]).count }).to eq(0)

    # A cashier's unpaid cancel waiting for the manager's PIN is not cooked meanwhile either.
    other = SecureRandom.uuid
    unpaid = cancelled_order(payments: [])
    unpaid[:id] = other
    expect(push(unpaid)).to include(status: "rejected", code: "approval.required")
    within(biz) do
      expect(Order.find(other).status).to eq("placed")
      expect(KitchenTicket.where(order_id: other).count).to eq(0)
    end
    expect(push(unpaid.merge(approver_pin: "9999", approval_codes: [ "orders.void" ]))).to include(status: "accepted")
    within(biz) do
      expect(Order.find(other).status).to eq("voided")
      expect(KitchenTicket.where(order_id: other).where.not(kind: "cancelled").count).to eq(0)
    end
  end

  it "still sends an order that was not cancelled to the kitchen" do
    record = cancelled_order(payments: [])
    record[:payload] = record[:payload].except(:voided, :void_reason).merge(status: "placed")
    expect(push(record)).to include(status: "accepted")
    expect(within(biz) { KitchenTicket.where(order_id: order_id).pluck(:kind) }).to eq([ "new" ])
    expect(within(biz) { OrderItem.where(order_id: order_id).pluck(:status) }).to eq([ "sent" ])
  end

  it "still voids an unpaid order cancelled on the till, and a Try again with the manager's PIN is not a duplicate that leaves it open" do
    expect(within(biz) { cashier.can?("orders.void") }).to be(false)
    first = push(cancelled_order(payments: []))
    expect(first).to include(status: "rejected", code: "approval.required")

    again = push(cancelled_order(payments: [], approver_pin: "9999", approval_codes: [ "orders.void" ]))
    expect(again).to include(status: "accepted")
    expect(order.status).to eq("voided")
    expect(within(biz) { Void.where(order_id: order_id).count }).to eq(1)
    expect(open_refusals).to be_empty
  end
end
