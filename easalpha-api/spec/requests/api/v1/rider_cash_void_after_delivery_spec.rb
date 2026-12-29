require "rails_helper"

# 29 Dec 2026 review (online-delivery-guests-2): cash a rider collected dropped out of what the rider must hand in
# when the order was voided after delivery, or the delivered delivery was unassigned, and the settlement preview
# then called it "paid at till".
RSpec.describe "Cash a rider collected, when the order is voided or the delivery unassigned", type: :request do
  let!(:owner) { signup_business }
  let(:biz) { owner.business }
  let!(:m) { build_menu!(biz) }
  let(:headers) { auth_headers(owner) }

  before { within(biz) { PaymentMethod.seed_defaults!(biz) unless PaymentMethod.exists? } }

  def preview(rider)
    get "/api/v1/riders/#{rider[:id]}/settlement_preview", headers: headers
    expect(response).to have_http_status(:ok), response.body
    json
  end

  # A delivery order, unpaid at the till, that the rider marks delivered with the cash collected.
  def delivered_order!(cash: nil)
    api_post "/api/v1/customers", { name: "Omar", phone: "03009998877", addresses: [ { line1: "Flat 3", area: "Gulberg" } ] }, headers: headers
    customer = json
    api_post "/api/v1/riders", { name: "Asad", phone: "03122222222" }, headers: headers
    rider = json
    api_post "/api/v1/orders", { order_type: "delivery", customer_id: customer[:id], address_id: customer[:addresses].first[:id], lines: [ { product_id: m[:burger].id, quantity: 2 } ], place: true }, headers: headers
    expect(response).to have_http_status(:created), response.body
    order = json
    api_post "/api/v1/orders/#{order[:id]}/delivery/assign", { rider_id: rider[:id] }, headers: headers
    delivery_id = json[:id]
    api_post "/api/v1/orders/#{order[:id]}/delivery/status", { status: "picked_up" }, headers: headers
    api_post "/api/v1/orders/#{order[:id]}/delivery/status", { status: "delivered", cash_collected_minor: cash || order[:total_minor] }, headers: headers
    expect(response).to have_http_status(:ok), response.body
    [ order, rider, delivery_id ]
  end

  it "refuses to void the order while the rider holds its cash, and says what to do" do
    order, rider, = delivered_order!
    expect(preview(rider)).to include(cash_collected_minor: order[:total_minor], expected_minor: order[:total_minor])

    api_post "/api/v1/orders/#{order[:id]}/void", { reason: "customer complained" }, headers: headers
    expect(response).to have_http_status(:conflict), response.body
    expect(json.dig(:error, :code)).to eq("order.rider_cash")
    expect(json.dig(:error, :message)).to include("Asad collected Rs 1160", "Take the payment and refund it", "set Cash collected to 0")
    expect(within(biz) { Order.find(order[:id]).status }).not_to eq("voided")
    expect(preview(rider)).to include(cash_collected_minor: order[:total_minor], expected_minor: order[:total_minor])

    # The cash is still what the rider hands in: nothing handed in is a shortage on record.
    api_post "/api/v1/riders/#{rider[:id]}/settle", { handed_in_minor: 0 }, headers: headers
    expect(response).to have_http_status(:created), response.body
    expect(json[:settlement][:difference_minor]).to eq(-order[:total_minor])
    expect(within(biz) { Notification.where(kind: "rider_short").count }).to eq(1)
  end

  it "voids once the cash collected is set to nothing: the rider gave it back, or never took it" do
    order, rider, delivery_id = delivered_order!
    api_post "/api/v1/deliveries/#{delivery_id}/cash", { cash_collected_minor: 0 }, headers: headers
    expect(response).to have_http_status(:ok), response.body
    api_post "/api/v1/orders/#{order[:id]}/void", { reason: "customer refused the food" }, headers: headers
    expect(response).to have_http_status(:ok), response.body
    expect(json[:status]).to eq("voided")
    expect(preview(rider)).to include(cash_collected_minor: 0, paid_at_till_minor: 0, expected_minor: 0)
  end

  it "voids an order that is not delivered yet, as before" do
    api_post "/api/v1/customers", { name: "Omar", phone: "03009998877", addresses: [ { line1: "Flat 3", area: "Gulberg" } ] }, headers: headers
    customer = json
    api_post "/api/v1/riders", { name: "Asad", phone: "03122222222" }, headers: headers
    rider = json
    api_post "/api/v1/orders", { order_type: "delivery", customer_id: customer[:id], address_id: customer[:addresses].first[:id], lines: [ { product_id: m[:chai].id } ], place: true }, headers: headers
    order = json
    api_post "/api/v1/orders/#{order[:id]}/delivery/assign", { rider_id: rider[:id] }, headers: headers
    api_post "/api/v1/orders/#{order[:id]}/void", { reason: "customer cancelled" }, headers: headers
    expect(response).to have_http_status(:ok), response.body
    expect(within(biz) { Delivery.find_by(order_id: order[:id]).status }).to eq("failed")
  end

  it "takes the payment and refunds it: the other way out the message names" do
    order, rider, = delivered_order!
    api_post "/api/v1/orders/#{order[:id]}/payments", { payments: [ { method_code: "cash", amount_minor: order[:total_minor], tendered_minor: order[:total_minor] } ] }, headers: headers
    expect(response).to have_http_status(:created), response.body
    expect(preview(rider)).to include(cash_collected_minor: 0, paid_at_till_minor: order[:total_minor], voided_minor: 0, expected_minor: 0)
  end

  # As the live server may hold them: voided after delivery before this fix.
  it "does not call the cash of an order voided before the fix paid at the till" do
    order, rider, = delivered_order!
    within(biz) { Order.where(id: order[:id]).update_all(status: "voided", voided_at: Time.current) }
    expect(preview(rider)).to include(cash_collected_minor: 0, collected_total_minor: order[:total_minor], paid_at_till_minor: 0, voided_minor: order[:total_minor], expected_minor: 0)
  end

  # 29 Dec 2026 check: the void was guarded only while the order's type was still delivery, and the till sends the
  # type with every save, so changing it first let the void through.
  it "refuses the void just the same after the order's type is changed" do
    order, rider, = delivered_order!
    api_patch "/api/v1/orders/#{order[:id]}", { order_type: "takeaway" }, headers: headers
    expect(response).to have_http_status(:ok), response.body
    expect(json[:order_type]).to eq("takeaway")
    due = json[:total_minor] # a takeaway is priced as one, so the rider owes up to what the order is due now
    expect(due).to be_positive

    api_post "/api/v1/orders/#{order[:id]}/void", { reason: "customer complained" }, headers: headers
    expect(response).to have_http_status(:conflict), response.body
    expect(json.dig(:error, :code)).to eq("order.rider_cash")
    expect(within(biz) { Order.find(order[:id]).status }).not_to eq("voided")
    expect(preview(rider)).to include(cash_collected_minor: due, voided_minor: 0, expected_minor: due)

    # Nothing handed in is a shortage on record, as for an order still of type delivery.
    api_post "/api/v1/riders/#{rider[:id]}/settle", { handed_in_minor: 0 }, headers: headers
    expect(response).to have_http_status(:created), response.body
    expect(json[:settlement][:difference_minor]).to eq(-due)
  end

  # 29 Dec 2026 check, the third way out: completed unpaid (Direct Unpaid Orders) the order is closed with nothing
  # paid, a closed order owes nothing, and the preview called the rider's cash "paid at till".
  describe "an order completed unpaid" do
    before { within(biz) { Setting.write!(biz, { "pos.order_behavior.direct_unpaid_orders" => true }) } }

    it "is refused while the rider holds its cash, says what to do, and the order ends paid once the rider is settled" do
      order, rider, = delivered_order!
      api_post "/api/v1/orders/#{order[:id]}/complete", {}, headers: headers
      expect(response).to have_http_status(:conflict), response.body
      expect(json.dig(:error, :code)).to eq("order.rider_cash")
      expect(json.dig(:error, :message)).to include("Asad collected Rs 1160", "Settle Asad", "take the payment", "set Cash collected to 0")
      expect(within(biz) { Order.find(order[:id]) }).to have_attributes(status: "dispatched", unpaid_direct: false)
      expect(preview(rider)).to include(cash_collected_minor: order[:total_minor], paid_at_till_minor: 0, expected_minor: order[:total_minor])

      # Settling takes the cash as the order's payment: the order is paid and done, with nothing left to complete unpaid.
      api_post "/api/v1/riders/#{rider[:id]}/settle", { handed_in_minor: order[:total_minor] }, headers: headers
      expect(response).to have_http_status(:created), response.body
      expect(json[:settlement][:difference_minor]).to eq(0)
      expect(within(biz) { Order.find(order[:id]) }).to have_attributes(status: "paid", payment_status: "paid", paid_minor: order[:total_minor], unpaid_direct: false)
    end

    it "still completes unpaid an order whose rider collected nothing, and one with no delivery" do
      order, rider, = delivered_order!(cash: 0)
      api_post "/api/v1/orders/#{order[:id]}/complete", {}, headers: headers
      expect(response).to have_http_status(:ok), response.body
      expect(json).to include(status: "closed", unpaid_direct: true)
      expect(preview(rider)).to include(cash_collected_minor: 0, paid_at_till_minor: 0, completed_unpaid_minor: 0, expected_minor: 0)

      api_post "/api/v1/orders", { order_type: "takeaway", lines: [ { product_id: m[:chai].id } ], place: true }, headers: headers
      api_post "/api/v1/orders/#{json[:id]}/complete", {}, headers: headers
      expect(response).to have_http_status(:ok), response.body
      expect(json).to include(status: "closed", unpaid_direct: true)
    end

    # As the live server may hold them: completed unpaid after delivery before this fix.
    it "does not call the cash of an order completed unpaid before the fix paid at the till" do
      order, rider, = delivered_order!
      within(biz) { Order.where(id: order[:id]).update_all(status: "closed", unpaid_direct: true, closed_at: Time.current) }
      expect(preview(rider)).to include(cash_collected_minor: 0, collected_total_minor: order[:total_minor], paid_at_till_minor: 0, voided_minor: 0, completed_unpaid_minor: order[:total_minor], expected_minor: 0)

      # Reopened, the order can be paid again, so its cash is the rider's to hand in once more.
      api_post "/api/v1/orders/#{order[:id]}/reopen", { reason: "rider still holds the cash" }, headers: headers
      expect(response).to have_http_status(:ok), response.body
      expect(preview(rider)).to include(cash_collected_minor: order[:total_minor], completed_unpaid_minor: 0, expected_minor: order[:total_minor])
    end
  end

  it "refuses to unassign a delivered delivery, and still unassigns an assigned one" do
    order, rider, delivery_id = delivered_order!
    api_post "/api/v1/deliveries/#{delivery_id}/unassign", {}, headers: headers
    expect(response).to have_http_status(:conflict), response.body
    expect(json.dig(:error, :code)).to eq("delivery.status")
    expect(within(biz) { Delivery.find(delivery_id).rider_id }).to eq(rider[:id])
    expect(preview(rider)).to include(deliveries_count: 1, cash_collected_minor: order[:total_minor])

    api_post "/api/v1/orders", { order_type: "delivery", customer_id: order[:customer_id], address_id: order[:address_id], lines: [ { product_id: m[:chai].id } ], place: true }, headers: headers
    second = json
    api_post "/api/v1/orders/#{second[:id]}/delivery/assign", { rider_id: rider[:id] }, headers: headers
    assigned_id = json[:id]
    api_post "/api/v1/deliveries/#{assigned_id}/unassign", {}, headers: headers
    expect(response).to have_http_status(:ok), response.body
    expect(json).to include(status: "unassigned", rider_id: nil)
    # Sent twice (a second tap, a retry): the same answer, not an error.
    api_post "/api/v1/deliveries/#{assigned_id}/unassign", {}, headers: headers
    expect(response).to have_http_status(:ok), response.body
  end
end
