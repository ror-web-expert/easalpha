require "rails_helper"

# Review of 29 Dec 2026. orders-payments-server-1: the cashier's 10 percent limit was weighed against each manual
# discount alone, so eight of 10 percent made 57 percent with no manager's PIN. orders-payments-server-4: the limit, a
# voucher's minimum spend and the loyalty cap were checked once, when the discount went on, and removing lines
# afterwards kept the whole discount (a Rs 500 voucher on a Rs 560 order, a bill paid whole with points).
RSpec.describe "Discount rules hold together and after the order changes", type: :request do
  let!(:owner) { signup_business }
  let(:biz) { owner.business }
  let!(:m) { build_menu!(biz) }
  let(:h) { auth_headers(owner) }
  let(:device) { within(biz) { Device.create!(branch: Branch.first, name: "Till", kind: "till", paired_at: Time.current) } }
  let(:cashier) { add_member!(biz, "cashier", pin: "1111") }
  let!(:manager) { add_member!(biz, "manager", pin: "9999") }
  let(:pos) { auth_headers(cashier, app: "pos", device: device) }
  let(:pin) { { approver_pin: "9999", approval_codes: [ "discounts.above_limit" ] } }

  before { within(biz) { PaymentMethod.seed_defaults!(biz) unless PaymentMethod.exists? } }

  def draft!(lines, as: pos, **attrs)
    api_post "/api/v1/orders", { order_type: "takeaway", lines: lines }.merge(attrs), headers: as
    expect(response).to have_http_status(:created), response.body
    json
  end

  def burgers(n) = [ { product_id: m[:burger].id, quantity: n } ]
  def discount!(o, as: pos, **body) = api_post("/api/v1/orders/#{o[:id]}/discounts", { reason: "Regular guest" }.merge(body), headers: as)
  def save!(o, lines, as: pos, **extra) = api_patch("/api/v1/orders/#{o[:id]}", { order_type: "takeaway", lines: lines }.merge(extra), headers: as)
  def rows(o) = within(biz) { DiscountApplied.where(order_id: o[:id]).order(:created_at, :id).map { |d| [ d.kind, d.amount_minor, d.approved_by_membership_id ] } }

  def needs_pin!
    expect(response).to have_http_status(:forbidden), response.body
    expect(json[:error][:code]).to eq("approval.required")
    expect(json[:error][:details][:permissions]).to eq([ "discounts.above_limit" ])
  end

  describe "the cashier's limit, for all the manual discounts on the order" do
    it "asks for a manager's PIN when a second discount takes the order above the limit" do
      o = draft!(burgers(3)) # Rs 1,350 before tax
      discount!(o, kind: "percent", value: 10)
      expect(response).to have_http_status(:ok), response.body
      discount!(o, kind: "percent", value: 10)
      needs_pin!
      discount!(o, kind: "fixed", value: 20) # Rs 20 more is above a tenth too
      needs_pin!
      expect(rows(o)).to eq([ [ "percent", 13_500, nil ] ])

      discount!(o, kind: "percent", value: 10, **pin)
      expect(response).to have_http_status(:ok), response.body
      expect(json).to include(discount_minor: 25_650)
      expect(rows(o)).to eq([ [ "percent", 13_500, nil ], [ "percent", 12_150, manager.id ] ])
    end

    it "takes several discounts that stay inside the limit together, on the order and on a line" do
      o = draft!(burgers(3) + [ { product_id: m[:chai].id, quantity: 1 } ]) # Rs 1,430
      discount!(o, kind: "percent", value: 5)
      expect(response).to have_http_status(:ok), response.body
      discount!(o, kind: "fixed", value: 50)
      expect(response).to have_http_status(:ok), response.body
      chai = json[:items].find { |i| i[:name] == "Chai" }
      discount!(o, kind: "percent", value: 10, order_item_id: chai[:id])
      expect(response).to have_http_status(:ok), response.body
      expect(json[:discount_minor]).to be <= 14_300
      discount!(o, kind: "fixed", value: 20) # 7,150 + 5,000 + what the chai line took + 2,000 is above Rs 143
      needs_pin!
    end

    it "does not count a manager's own discount, a coupon or a voucher against the cashier" do
      within(biz) { Promotion.create!(name: "Ten off", kind: "coupon", value: 10, coupon_code: "TENOFF", valid_from: 1.hour.ago, valid_to: 7.days.from_now) }
      o = draft!(burgers(3))
      discount!(o, as: h, kind: "percent", value: 30) # the owner needs nobody's PIN
      expect(response).to have_http_status(:ok), response.body
      discount!(o, kind: "promotion", coupon_code: "TENOFF")
      expect(response).to have_http_status(:ok), response.body
      discount!(o, kind: "percent", value: 10)
      expect(response).to have_http_status(:ok), response.body
      expect(rows(o).map(&:first)).to eq(%w[percent promotion percent])
    end
  end

  # 29 Dec 2026 check: a discount on one line stays on the order when that line is taken off, and it kept the amount
  # it last took. The limit counted that amount, so a cashier's ordinary save was refused for a discount of nothing
  # that the till no longer shows, and an honest discount afterwards was refused too.
  describe "a discount on a line that was taken off the order" do
    def line_discount!(o, name)
      line = o[:items].find { |i| i[:name] == name }
      discount!(o, kind: "percent", value: 10, order_item_id: line[:id])
      expect(response).to have_http_status(:ok), response.body
      json[:items].reject { |i| i[:status] == "cancelled" }.map { |i| { id: i[:id], product_id: i[:product_id], quantity: i[:quantity] } }
    end

    it "does not hold up the cashier's save, and gives nothing" do
      o = draft!(burgers(1) + [ { product_id: m[:chai].id, quantity: 1 } ]) # Rs 450 + Rs 80
      lines = line_discount!(o, "Zinger Burger")
      expect(rows(o)).to eq([ [ "percent", 4_500, nil ] ])
      save!(o, lines.select { |l| l[:product_id] == m[:chai].id })          # the customer drops the burger
      expect(response).to have_http_status(:ok), response.body
      expect(json).to include(subtotal_minor: 8_000, discount_minor: 0, total_minor: 9_280)
      expect(rows(o)).to eq([ [ "percent", 0, nil ] ])
      within(biz) { expect(AuditLog.where(action: "discount", record_id: o[:id]).where("after ->> 'above_limit' = 'true'")).to be_empty }

      # The burger was the only line and is swapped for a chai: the same.
      swap = draft!(burgers(1))
      line_discount!(swap, "Zinger Burger")
      save!(swap, [ { product_id: m[:chai].id, quantity: 1 } ])
      expect(response).to have_http_status(:ok), response.body
      expect(json).to include(subtotal_minor: 8_000, discount_minor: 0)
    end

    it "does not count against an honest discount given afterwards" do
      o = draft!(burgers(1) + [ { product_id: m[:chai].id, quantity: 10 } ]) # Rs 450 + Rs 800
      lines = line_discount!(o, "Zinger Burger")
      save!(o, lines.select { |l| l[:product_id] == m[:chai].id })
      expect(response).to have_http_status(:ok), response.body
      expect(json).to include(subtotal_minor: 80_000, discount_minor: 0)
      discount!(o, kind: "percent", value: 10)                               # Rs 80 of the Rs 800 left: inside the limit
      expect(response).to have_http_status(:ok), response.body
      expect(json).to include(discount_minor: 8_000)
      discount!(o, kind: "fixed", value: 20)                                 # and the limit still holds for what is left
      needs_pin!
    end
  end

  describe "after lines are removed" do
    it "asks for a manager's PIN when a fixed discount is now above the cashier's limit, and keeps the order as it was without one" do
      o = draft!(burgers(10) + [ { product_id: m[:chai].id, quantity: 1 } ]) # Rs 4,580
      discount!(o, kind: "fixed", value: 450)                                 # 9.8 percent
      expect(response).to have_http_status(:ok), response.body
      save!(o, burgers(1))                                                    # Rs 450: the discount would be the whole order
      needs_pin!
      get "/api/v1/orders/#{o[:id]}", headers: pos
      expect(json).to include(subtotal_minor: 458_000, discount_minor: 45_000)
      expect(json[:items].count { |i| i[:status] != "cancelled" }).to eq(2)

      save!(o, burgers(10))                                                   # Rs 4,500: a tenth exactly, no PIN
      expect(response).to have_http_status(:ok), response.body

      save!(o, burgers(1), **pin)
      expect(response).to have_http_status(:ok), response.body
      expect(json).to include(subtotal_minor: 45_000, discount_minor: 45_000, total_minor: 0)
      expect(rows(o)).to eq([ [ "fixed", 45_000, manager.id ] ])
      within(biz) { expect(AuditLog.where(action: "discount", record_id: o[:id]).where("after ->> 'above_limit' = 'true'").count).to eq(1) }
      save!(o, burgers(1) + [ { product_id: m[:chai].id, quantity: 1 } ])     # approved: later saves do not ask again
      expect(response).to have_http_status(:ok), response.body
    end

    it "gives nothing for a voucher while the order is below its minimum spend, and gives it again above" do
      api_post "/api/v1/voucher_batches", { name: "Eid gift", kind: "public", value_kind: "fixed", value: 500, min_spend_minor: 200_000, public_code: "EID500" }, headers: h
      expect(response).to have_http_status(:created), response.body
      small = draft!([ { product_id: m[:chai].id, quantity: 7 } ])
      discount!(small, voucher_code: "EID500")
      expect(json[:error][:code]).to eq("voucher.min_spend")

      o = draft!(burgers(5) + [ { product_id: m[:chai].id, quantity: 1 } ]) # Rs 2,330
      discount!(o, voucher_code: "EID500")
      expect(response).to have_http_status(:ok), response.body
      expect(json).to include(discount_minor: 50_000)
      save!(o, [ { product_id: m[:chai].id, quantity: 7 } ])                # Rs 560
      expect(response).to have_http_status(:ok), response.body
      expect(json).to include(subtotal_minor: 56_000, discount_minor: 0, total_minor: 64_960)
      expect(rows(o)).to eq([ [ "voucher", 0, nil ] ])
      save!(o, [ { product_id: m[:chai].id, quantity: 25 } ])               # Rs 2,000: the voucher counts again
      expect(json).to include(subtotal_minor: 200_000, discount_minor: 50_000)
    end

    it "keeps points to the loyalty cap of the bill as it is now, and leaves a redemption option alone" do
      api_patch "/api/v1/loyalty/settings", { loyalty_enabled: true }, headers: h
      sara = within(biz) { Customer.create!(name: "Sara", phone: "+923001112233", loyalty_points: 2_000) }
      low = draft!(burgers(2), customer_id: sara.id)
      api_post "/api/v1/orders/#{low[:id]}/redeem_points", { points: 900 }, headers: pos
      expect(json[:error][:code]).to eq("loyalty.cap")

      o = draft!(burgers(4) + [ { product_id: m[:chai].id, quantity: 1 } ], customer_id: sara.id) # Rs 1,880
      api_post "/api/v1/orders/#{o[:id]}/redeem_points", { points: 900 }, headers: pos
      expect(response).to have_http_status(:ok), response.body
      expect(json).to include(discount_minor: 90_000)
      save!(o, burgers(2), customer_id: sara.id)                                                   # Rs 900: half is Rs 450
      expect(response).to have_http_status(:ok), response.body
      expect(json).to include(subtotal_minor: 90_000, discount_minor: 45_000, total_minor: 52_200)
      save!(o, burgers(4), customer_id: sara.id)                                                   # Rs 1,800: all Rs 900 again
      expect(json).to include(discount_minor: 90_000)

      # A free item is worth its price whatever share of the bill that is: the cap is for points paid as money.
      api_post "/api/v1/loyalty/redemption_options", { name: "Free chai", points: 50, kind: "free_item", value: 1, product_id: m[:chai].id }, headers: h
      expect(response).to have_http_status(:created), response.body
      option = json[:id]
      free = draft!([ { product_id: m[:chai].id, quantity: 1 } ], customer_id: sara.id)
      api_post "/api/v1/orders/#{free[:id]}/redeem_option", { option_id: option }, headers: pos
      expect(response).to have_http_status(:ok), response.body
      expect(json).to include(subtotal_minor: 8_000, discount_minor: 8_000)
      save!(free, [ { id: json[:items].first[:id], product_id: m[:chai].id, quantity: 1 } ], customer_id: sara.id)
      expect(json).to include(discount_minor: 8_000)
    end
  end
end
