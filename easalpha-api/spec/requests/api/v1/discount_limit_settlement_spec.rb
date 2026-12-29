require "rails_helper"

# 29 Dec 2026 check of the discount-limit fix. The limit on manual discounts together was asked where a discount is
# added and where a save changes the order. Two roads changed an order's lines or discounts and priced it again with
# no question: merging two tables, and turning a guest's round away. A cashier with a 10 percent limit reached 19
# percent, and a bill of Rs 0, with no PIN and no manager's name. The question is now asked once more where the order
# is settled: when money is taken for it at a till (online or from the sync queue), and when it is completed with
# nothing more to pay.
RSpec.describe "The discount limit where an order is settled", type: :request do
  let!(:owner) { signup_business }
  let(:biz) { owner.business }
  let!(:m) { build_menu!(biz) }
  let(:h) { auth_headers(owner) }
  let(:branch) { within(biz) { Branch.first } }
  let(:device) { within(biz) { Device.create!(branch: branch, name: "Till", kind: "till", paired_at: Time.current) } }
  let(:cashier) { add_member!(biz, "cashier", pin: "1111") }
  let!(:manager) { add_member!(biz, "manager", pin: "9999") }
  let(:pos) { auth_headers(cashier, app: "pos", device: device) }
  let(:pin) { { approver_pin: "9999", approval_codes: [ "discounts.above_limit" ] } }

  before { within(biz) { PaymentMethod.seed_defaults!(biz) unless PaymentMethod.exists? } }

  def table!(code) = within(biz) { DiningTable.create!(branch: branch, code: code, seats: 4) }

  def order!(lines, as: pos, **attrs)
    api_post "/api/v1/orders", { order_type: "takeaway", lines: lines, place: true }.merge(attrs), headers: as
    expect(response).to have_http_status(:created), response.body
    json
  end

  def burgers(n) = [ { product_id: m[:burger].id, quantity: n } ]

  def discount!(o, as: pos, **body)
    api_post("/api/v1/orders/#{o[:id]}/discounts", { reason: "Regular guest" }.merge(body), headers: as)
    expect(response).to have_http_status(:ok), response.body
    json
  end

  def pay!(o, amount, as: pos, **extra) = api_post("/api/v1/orders/#{o[:id]}/payments", { payments: [ { method_code: "cash", amount_minor: amount, tendered_minor: amount } ] }.merge(extra), headers: as)
  def rows(o) = within(biz) { DiscountApplied.where(order_id: o[:id]).order(:created_at, :id).map { |d| [ d.kind, d.amount_minor, d.approved_by_membership_id ] } }
  def approvals(o) = within(biz) { AuditLog.where(action: "discount", record_id: o[:id]).where("after ->> 'above_limit' = 'true'").count }
  def push(records, headers: pos) = api_post("/api/v1/sync/push", { records: records }, headers: headers).then { json[:results] }

  def needs_pin!
    expect(response).to have_http_status(:forbidden), response.body
    expect(json[:error][:code]).to eq("approval.required")
    expect(json[:error][:details][:permissions]).to eq([ "discounts.above_limit" ])
    expect(json[:error][:message]).to include("Ask a manager for a PIN, or take a discount off")
  end

  # Two tables of 2 burgers (Rs 900) with 10 percent each, merged: Rs 1,800 with Rs 342 off, 19 percent.
  def merged!
    t1, t2 = table!("T1"), table!("T2")
    a = order!(burgers(2), order_type: "dine_in", table_id: t1.id)
    b = order!(burgers(2), order_type: "dine_in", table_id: t2.id)
    [ a, b ].each { |o| discount!(o, kind: "percent", value: 10) }
    api_post "/api/v1/tables/#{t1.id}/merge", { into_table_id: t2.id }, headers: pos
    expect(response).to have_http_status(:ok), response.body
    get "/api/v1/orders/#{b[:id]}", headers: pos
    expect(json).to include(subtotal_minor: 180_000, discount_minor: 34_200)
    json
  end

  describe "two discounted tables merged into one order" do
    it "takes no money without a manager's PIN, and takes it with one, the manager's name on the discounts" do
      o = merged!
      pay!(o, o[:total_minor])
      needs_pin!
      within(biz) do
        expect(Payment.where(order_id: o[:id])).not_to exist
        expect(Order.find(o[:id])).to have_attributes(paid_minor: 0, payment_status: "unpaid")
      end
      expect(rows(o).map(&:last)).to eq([ nil, nil ])

      pay!(o, o[:total_minor], approver_pin: "0000", approval_codes: [ "discounts.above_limit" ]) # a wrong PIN approves nothing
      needs_pin!

      pay!(o, o[:total_minor], **pin)
      expect(response).to have_http_status(:created), response.body
      expect(json[:order]).to include(status: "paid", discount_minor: 34_200)
      expect(rows(o)).to eq([ [ "percent", 18_000, manager.id ], [ "percent", 16_200, manager.id ] ])
      expect(approvals(o)).to eq(1)
    end

    it "takes the money with no PIN once a discount is taken off, or when a manager takes it" do
      o = merged!
      second = within(biz) { DiscountApplied.where(order_id: o[:id]).order(:created_at, :id).last.id }
      delete "/api/v1/orders/#{o[:id]}/discounts/#{second}", headers: pos
      expect(response).to have_http_status(:ok), response.body
      expect(json).to include(discount_minor: 18_000)
      pay!(o, json[:total_minor])
      expect(response).to have_http_status(:created), response.body
      expect(approvals(o)).to eq(0)

      other = merged_again!
      pay!(other, other[:total_minor], as: auth_headers(manager, app: "pos", device: device))
      expect(response).to have_http_status(:created), response.body
      expect(rows(other).map(&:last)).to eq([ manager.id, manager.id ]) # the manager who took the money stands behind them
    end

    def merged_again!
      t3, t4 = table!("T3"), table!("T4")
      a = order!(burgers(2), order_type: "dine_in", table_id: t3.id)
      b = order!(burgers(2), order_type: "dine_in", table_id: t4.id)
      [ a, b ].each { |o| discount!(o, kind: "percent", value: 10) }
      api_post "/api/v1/tables/#{t3.id}/merge", { into_table_id: t4.id }, headers: pos
      expect(response).to have_http_status(:ok), response.body
      get "/api/v1/orders/#{b[:id]}", headers: pos
      json
    end

    it "is refused from the sync queue the same way, and accepted with the manager's PIN on the record" do
      o = merged!
      record = { type: "payment", id: SecureRandom.uuid, membership_id: cashier.id, payload: { order_id: o[:id], method_code: "cash", amount_minor: o[:total_minor], tendered_minor: o[:total_minor] } }
      result = push([ record ]).first
      expect(result).to include(status: "rejected", code: "approval.required")
      expect(result[:details][:permissions]).to eq([ "discounts.above_limit" ])
      within(biz) { expect(Payment.where(order_id: o[:id])).not_to exist }

      expect(push([ record.merge(pin) ]).first[:status]).to eq("accepted")
      within(biz) { expect(Order.find(o[:id])).to have_attributes(status: "paid", paid_minor: o[:total_minor]) }
      expect(rows(o).map(&:last)).to eq([ manager.id, manager.id ])
    end
  end

  describe "a fixed discount sized against a guest's round that is then turned away" do
    # A till order of 1 burger (Rs 450) on a table; a guest's round of 9 burgers and a chai waits; the cashier gives a
    # fixed Rs 450 (9.8 percent of Rs 4,580) and turns the round away: Rs 450 off a Rs 450 bill.
    def emptied_by_reject!
      table = table!("T7")
      api_patch("/api/v1/branches/#{branch.id}", { qr_settings: { enabled: true, cashier_accept: true, guest_name: false } }, headers: h)
      o = order!(burgers(1), order_type: "dine_in", table_id: table.id)
      api_post "/api/v1/qr/#{table.qr_token}/orders", { client_id: SecureRandom.uuid, lines: burgers(9) + [ { product_id: m[:chai].id, quantity: 1 } ] }
      expect(response).to have_http_status(:created), response.body
      discount!(o, kind: "fixed", value: 450)
      api_post "/api/v1/qr_orders/#{o[:id]}/reject", { reason: "Kitchen closed" }, headers: pos
      expect(response).to have_http_status(:ok), response.body
      expect(json).to include(subtotal_minor: 45_000, discount_minor: 45_000, total_minor: 0)
      o
    end

    it "is not completed at Rs 0 without a manager's PIN, and is with one" do
      o = emptied_by_reject!
      api_post "/api/v1/orders/#{o[:id]}/complete", {}, headers: pos
      needs_pin!
      within(biz) { expect(Order.find(o[:id])).to have_attributes(status: "placed", closed_at: nil, receipt_number: nil) }

      api_post "/api/v1/orders/#{o[:id]}/complete", pin, headers: pos
      expect(response).to have_http_status(:ok), response.body
      expect(json).to include(status: "closed", total_minor: 0)
      expect(rows(o)).to eq([ [ "fixed", 45_000, manager.id ] ])
      expect(approvals(o)).to eq(1)
    end

    it "is left open by Mark All Completed, which goes on with the rest" do
      o = emptied_by_reject!
      free = order!(burgers(1), as: h, is_staff_meal: true, staff_meal_reason: "Chef")
      api_post "/api/v1/orders/bulk_complete", {}, headers: pos
      expect(response).to have_http_status(:ok), response.body
      expect(json).to include(completed: 1, skipped_discount: 1)
      within(biz) do
        expect(Order.find(o[:id]).status).to eq("placed")
        expect(Order.find(free[:id]).status).to eq("closed")
      end
    end
  end

  describe "orders the limit does not concern" do
    it "takes the money with no PIN for a discount inside the limit, one a manager approved, and a manager's own" do
      inside = order!(burgers(2))
      inside = discount!(inside, kind: "percent", value: 10)
      pay!(inside, inside[:total_minor])
      expect(response).to have_http_status(:created), response.body

      approved = order!(burgers(2))
      api_post "/api/v1/orders/#{approved[:id]}/discounts", { kind: "percent", value: 30, reason: "Complaint" }.merge(pin), headers: pos
      expect(response).to have_http_status(:ok), response.body
      pay!(approved, json[:total_minor])
      expect(response).to have_http_status(:created), response.body

      owners = order!(burgers(2))
      owners = discount!(owners, as: h, kind: "percent", value: 50)
      pay!(owners, owners[:total_minor])
      expect(response).to have_http_status(:created), response.body
      expect(approvals(inside) + approvals(approved) + approvals(owners)).to eq(0)
    end

    it "does not hold up a cashier with a lower limit taking the money for a discount inside its giver's limit" do
      senior = within(biz) do
        role = Role.find_by!(system_key: "cashier").copy!(name: "Senior cashier")
        role.role_permissions.find_by!(permission_code: "discounts.apply").update!(limit_value: 20)
        Membership.create!(user: create(:user), role: role, status: "active")
      end
      o = order!(burgers(2), as: auth_headers(senior, app: "pos", device: device))
      o = discount!(o, as: auth_headers(senior, app: "pos", device: device), kind: "percent", value: 15)
      pay!(o, o[:total_minor]) # the cashier, limit 10 percent
      expect(response).to have_http_status(:created), response.body
      expect(rows(o)).to eq([ [ "percent", 13_500, nil ] ])
    end
  end
end
