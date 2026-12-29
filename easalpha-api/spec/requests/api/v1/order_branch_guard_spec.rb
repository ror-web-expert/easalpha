require "rails_helper"

# Review of 29 Dec 2026 (orders-payments-server-9): a cashier limited to one branch was refused the other branch's
# order list (403 branch.not_allowed), but opened, changed, discounted, paid, refunded and printed one of its orders by
# id, because only the branch in the header was checked, never the order's own. The ids come from a customer's order
# list, which covers every branch.
RSpec.describe "An order of a branch the member does not work at", type: :request do
  let!(:owner) { signup_business }
  let(:biz) { owner.business }
  let!(:m) { build_menu!(biz) }
  let(:headers) { auth_headers(owner) }
  let(:b1) { within(biz) { Branch.order(:created_at).first } }
  let!(:b2) { within(biz) { Branch.create!(name: "Gulberg", code: "GUL") } }
  let(:limited) { within(biz) { add_member!(biz, "cashier", pin: "1111").tap { |x| x.update!(all_branches: false, branch_ids: [ b1.id ]) } } }
  let(:device) { within(biz) { Device.create!(branch: b1, name: "Till", kind: "till", paired_at: Time.current, code: "T8") } }
  let(:pos) { auth_headers(limited, app: "pos", device: device) }
  let(:customer) { within(biz) { Customer.create!(name: "Sara Malik", phone: "+923001110001") } }

  before do
    within(biz) do
      PaymentMethod.seed_defaults!(biz) unless PaymentMethod.exists?
      biz.update!(settings: biz.settings.merge("loyalty_enabled" => true))
      customer.update!(loyalty_points: 1_000)
    end
  end

  def order_at!(branch, as: headers)
    api_post "/api/v1/orders", { order_type: "takeaway", customer_id: customer.id, lines: [ { product_id: m[:burger].id, quantity: 2 } ], place: true }, headers: as.merge("X-Branch-Id" => branch.id)
    expect(response).to have_http_status(:created), response.body
    json
  end

  def refused!(what)
    expect(response).to have_http_status(:forbidden), "#{what}: #{response.status} #{response.body.first(300)}"
    expect(json[:error][:code]).to eq("branch.not_allowed"), what
  end

  it "is refused by id on every order action, while the member's own branch works as before" do
    far = order_at!(b2)
    id = far[:id]
    expect(within(biz) { limited.branch_allowed?(b2.id) }).to be(false)

    get "/api/v1/orders/#{id}", headers: pos
    refused!("show")
    api_patch "/api/v1/orders/#{id}", { order_type: "takeaway", lines: [ { product_id: m[:chai].id, quantity: 1 } ] }, headers: pos
    refused!("update")
    api_post "/api/v1/orders/#{id}/discounts", { kind: "percent", value: 10, reason: "regular" }, headers: pos
    refused!("discount")
    api_post "/api/v1/orders/#{id}/payments", { payments: [ { method_code: "cash", amount_minor: far[:total_minor], tendered_minor: far[:total_minor] } ] }, headers: pos
    refused!("payment")
    api_post "/api/v1/orders/#{id}/void", { reason: "mistake" }, headers: pos
    refused!("void")
    api_post "/api/v1/orders/#{id}/tax_choice", { none: true }, headers: pos
    refused!("tax choice")
    api_post "/api/v1/orders/#{id}/serve", {}, headers: pos
    refused!("serve")
    api_post "/api/v1/orders/#{id}/complete", {}, headers: pos
    refused!("complete")
    get "/api/v1/orders/#{id}/receipt", headers: pos
    refused!("receipt")
    api_post "/api/v1/orders/#{id}/receipt/printed", {}, headers: pos
    refused!("receipt printed")
    api_post "/api/v1/orders/#{id}/redeem_points", { points: 100 }, headers: pos
    refused!("redeem points")
    # A repeated create with the other branch's order id is not answered with that order either.
    api_post "/api/v1/orders", { id: id, order_type: "takeaway", lines: [ { product_id: m[:chai].id } ] }, headers: pos
    refused!("create with its id")

    within(biz) do
      o = Order.find(id)
      expect(o).to have_attributes(status: "placed", total_minor: far[:total_minor], paid_minor: 0, discount_minor: 0)
      expect(Payment.where(order_id: id)).not_to exist
      expect(customer.reload.loyalty_points).to eq(1_000)
    end

    # Paid by someone who works there, its refund is refused to the limited member too.
    api_post "/api/v1/orders/#{id}/payments", { payments: [ { method_code: "cash", amount_minor: far[:total_minor], tendered_minor: far[:total_minor] } ] }, headers: headers.merge("X-Branch-Id" => b2.id)
    expect(response).to have_http_status(:created), response.body
    api_post "/api/v1/orders/#{id}/refunds", { amount_minor: 1_000, method_code: "cash", reason: "cold" }, headers: pos
    refused!("refund")
    api_post "/api/v1/orders/#{id}/reopen", {}, headers: pos
    refused!("reopen")

    # The member's own branch: nothing changed.
    near = order_at!(b1, as: pos)
    get "/api/v1/orders/#{near[:id]}", headers: pos
    expect(response).to have_http_status(:ok), response.body
    api_post "/api/v1/orders/#{near[:id]}/payments", { payments: [ { method_code: "cash", amount_minor: near[:total_minor], tendered_minor: near[:total_minor] } ] }, headers: pos
    expect(response).to have_http_status(:created), response.body
    get "/api/v1/orders/#{near[:id]}/receipt", headers: pos
    expect(response).to have_http_status(:ok), response.body
  end

  # 29 Dec 2026 check: refused by the order actions, the same member on the same till still changed and paid the other
  # branch's order through the sync queue, which loaded an order by its id alone; the kitchen's start and bump and the
  # QR accept and reject did too.
  describe "through the sync queue, the kitchen and the QR queue" do
    let!(:manager) { add_member!(biz, "manager", pin: "9999") }

    def push(records, as: pos) = api_post("/api/v1/sync/push", { records: records }, headers: as).then { json[:results] }
    def record(type, order_id, payload, id: SecureRandom.uuid) = { type: type, id: type == "order_update" ? order_id : id, membership_id: limited.id, payload: payload }

    def refused_record!(result, what)
      expect(result).to include(status: "rejected", code: "branch.not_allowed"), "#{what}: #{result.inspect}"
    end

    it "refuses every queued record that names the other branch's order, and leaves the order as it was" do
      far = order_at!(b2)
      id = far[:id]
      refused_record!(push([ record("order_update", id, { order_type: "takeaway", client_seq: "1", lines: [ { product_id: m[:chai].id, quantity: 1 } ] }) ]).first, "order update")
      refused_record!(push([ record("payment", id, { order_id: id, method_code: "cash", amount_minor: far[:total_minor], tendered_minor: far[:total_minor] }) ]).first, "payment")
      refused_record!(push([ record("void", id, { order_id: id, reason: "mistake" }).merge(approver_pin: "9999", approval_codes: [ "orders.void" ]) ]).first, "void")
      # The order record sent again with the other branch's order id brings it no payment either.
      again = { type: "order", id: id, membership_id: limited.id, payload: { order_type: "takeaway", status: "placed", lines: [ { product_id: m[:chai].id, quantity: 1 } ], payments: [ { id: SecureRandom.uuid, method_code: "cash", amount_minor: far[:total_minor] } ] } }
      refused_record!(push([ again ]).first, "order sent again")
      within(biz) do
        o = Order.find(id)
        expect(o).to have_attributes(status: "placed", total_minor: far[:total_minor], paid_minor: 0, branch_id: b2.id)
        expect(o.active_items.map(&:name_snapshot)).to eq([ "Zinger Burger" ])
        expect(Payment.where(order_id: id)).not_to exist
      end

      # Paid where it belongs, its refund from the other branch's queue is refused too.
      api_post "/api/v1/orders/#{id}/payments", { payments: [ { method_code: "cash", amount_minor: far[:total_minor], tendered_minor: far[:total_minor] } ] }, headers: headers.merge("X-Branch-Id" => b2.id)
      expect(response).to have_http_status(:created), response.body
      refund = record("refund", id, { order_id: id, amount_minor: 1_000, method_code: "cash", reason: "cold" }).merge(approver_pin: "9999", approval_codes: [ "orders.refund" ])
      refused_record!(push([ refund ]).first, "refund")
      within(biz) { expect(Refund.where(order_id: id)).not_to exist }

      # The member's own branch: the queue works as before.
      near = order_at!(b1, as: pos)
      paid = push([ record("payment", near[:id], { order_id: near[:id], method_code: "cash", amount_minor: near[:total_minor], tendered_minor: near[:total_minor] }) ]).first
      expect(paid[:status]).to eq("accepted"), paid.inspect
    end

    it "refuses the kitchen's start and bump and the QR accept and reject by the other branch's order id" do
      far = order_at!(b2)
      id = far[:id]
      line = far[:items].first[:id]
      api_post "/api/v1/kitchen/orders/#{id}/start", {}, headers: pos
      refused!("kitchen start")
      api_post "/api/v1/kitchen/orders/#{id}/bump", {}, headers: pos
      refused!("kitchen bump")
      api_post "/api/v1/kitchen/items/#{line}/bump", {}, headers: pos
      refused!("kitchen line bump")
      api_post "/api/v1/qr_orders/#{id}/accept", {}, headers: pos
      refused!("QR accept")
      api_post "/api/v1/qr_orders/#{id}/reject", { reason: "closed" }, headers: pos
      refused!("QR reject")
      # A kitchen screen with nobody signed in bumps its own branch's orders only.
      screen = within(biz) { Device.create!(branch: b1, name: "Grill screen", kind: "kitchen", paired_at: Time.current, code: "K1") }
      api_post "/api/v1/kitchen/orders/#{id}/bump", {}, headers: device_headers(screen)
      refused!("kitchen screen of another branch")
      within(biz) { expect(Order.find(id)).to have_attributes(status: "placed", ready_at: nil) }

      near = order_at!(b1, as: pos)
      api_post "/api/v1/kitchen/orders/#{near[:id]}/bump", {}, headers: device_headers(screen)
      expect(response).to have_http_status(:ok), response.body
      expect(json[:status]).to eq("ready")
    end
  end

  it "stays open to a member who works at every branch, from whichever branch they are signed in to" do
    far = order_at!(b2)
    get "/api/v1/orders/#{far[:id]}", headers: headers # the owner, with the first branch in the header
    expect(response).to have_http_status(:ok), response.body
    both = within(biz) { add_member!(biz, "cashier", pin: "2222").tap { |x| x.update!(all_branches: false, branch_ids: [ b1.id, b2.id ]) } }
    get "/api/v1/orders/#{far[:id]}", headers: auth_headers(both, app: "pos", device: device)
    expect(response).to have_http_status(:ok), response.body
  end
end
