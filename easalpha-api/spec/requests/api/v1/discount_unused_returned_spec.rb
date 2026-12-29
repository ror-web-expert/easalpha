require "rails_helper"

# 29 Dec 2026 check of orders-payments-server-4. The points cap and a voucher's minimum spend now hold on every
# recalculation, so a discount can shrink after it went on. What it had taken from the customer stayed taken: 900
# points for Rs 450 off, and a one-use voucher spent on a discount of Rs 0, with nothing on the till saying so. When
# the sale is settled (paid, or completed with nothing more to pay) the points that bought nothing go back and a
# voucher that gave nothing is free again. Until then nothing moves, so an order that grows again keeps its discount.
RSpec.describe "What a discount took and did not use goes back when the sale is settled", type: :request do
  let!(:owner) { signup_business }
  let(:biz) { owner.business }
  let!(:m) { build_menu!(biz) }
  let(:h) { auth_headers(owner) }
  let(:device) { within(biz) { Device.create!(branch: Branch.first, name: "Till", kind: "till", paired_at: Time.current) } }
  let(:cashier) { add_member!(biz, "cashier", pin: "1111") }
  let(:pos) { auth_headers(cashier, app: "pos", device: device) }
  let(:sara) { within(biz) { Customer.create!(name: "Sara", phone: "+923001112233", loyalty_points: 2_000) } }

  before { within(biz) { PaymentMethod.seed_defaults!(biz) unless PaymentMethod.exists? } }

  def burgers(n) = [ { product_id: m[:burger].id, quantity: n } ]
  def chai(n) = [ { product_id: m[:chai].id, quantity: n } ]

  def order!(lines, **attrs)
    api_post "/api/v1/orders", { order_type: "takeaway", lines: lines, place: true }.merge(attrs), headers: pos
    expect(response).to have_http_status(:created), response.body
    json
  end

  def save!(o, lines, **extra)
    api_patch("/api/v1/orders/#{o[:id]}", { order_type: "takeaway", lines: lines }.merge(extra), headers: pos)
    expect(response).to have_http_status(:ok), response.body
    json
  end

  def pay!(o, amount)
    api_post "/api/v1/orders/#{o[:id]}/payments", { payments: [ { method_code: "cash", amount_minor: amount, tendered_minor: amount } ] }, headers: pos
    expect(response).to have_http_status(:created), response.body
    json
  end

  def points = within(biz) { sara.reload.loyalty_points }
  def point_rows(o) = within(biz) { LoyaltyTransaction.where(order_id: o[:id]).order(:occurred_at, :created_at).pluck(:kind, :points) }
  def rows(o) = within(biz) { DiscountApplied.where(order_id: o[:id]).order(:created_at, :id).map { |d| [ d.kind, d.value.to_f, d.amount_minor, d.reason ] } }

  describe "loyalty points above the cap" do
    before { api_patch "/api/v1/loyalty/settings", { loyalty_enabled: true }, headers: h }

    # 4 burgers and a chai, Rs 1,880: 900 points are Rs 900 off. Cut to 2 burgers, Rs 900: half is Rs 450.
    def redeemed_then_cut!
      o = order!(burgers(4) + chai(1), customer_id: sara.id)
      api_post "/api/v1/orders/#{o[:id]}/redeem_points", { points: 900 }, headers: pos
      expect(response).to have_http_status(:ok), response.body
      expect(points).to eq(1_100)
      kept = json[:items].select { |i| i[:name] == "Zinger Burger" }.map { |i| { id: i[:id], product_id: i[:product_id], quantity: 2 } }
      [ o, kept ]
    end

    it "gives back the points that bought nothing when the order is paid, and the receipt says what was used" do
      o, kept = redeemed_then_cut!
      cut = save!(o, kept, customer_id: sara.id)
      expect(cut).to include(subtotal_minor: 90_000, discount_minor: 45_000, total_minor: 52_200)
      expect(points).to eq(1_100) # nothing moves until the sale is settled: the order may still grow again
      expect(rows(o)).to eq([ [ "loyalty", 900.0, 45_000, "900 loyalty points" ] ])

      paid = pay!(o, 52_200)
      expect(paid[:order]).to include(status: "paid", discount_minor: 45_000, total_minor: 52_200)
      expect(paid[:order][:discounts].first).to include(reason: "450 loyalty points", amount_minor: 45_000)
      expect(rows(o)).to eq([ [ "loyalty", 450.0, 45_000, "450 loyalty points" ] ])
      expect(point_rows(o)).to eq([ [ "redeem", -900 ], [ "refund", 450 ], [ "earn", 5 ] ])
      expect(points).to eq(1_555) # 2,000 less the 450 used, plus the 5 the sale earned

      # A full refund afterwards leaves the customer whole: the 5 earned come back off, the 450 used go back.
      api_post "/api/v1/orders/#{o[:id]}/refunds", { amount_minor: 52_200, method_code: "cash", reason: "Returned" }, headers: h
      expect(response).to have_http_status(:created), response.body
      expect(points).to eq(2_000)
    end

    it "gives them back when the order is completed with nothing more to pay" do
      o, kept = redeemed_then_cut!
      api_post "/api/v1/orders/#{o[:id]}/payments", { payments: [ { method_code: "cash", amount_minor: 52_200, tendered_minor: 52_200 } ] }, headers: pos
      expect(response).to have_http_status(:created), response.body
      expect(json[:order]).to include(payment_status: "partial") # Rs 1,136.80 was due
      save!(o, kept, customer_id: sara.id)                        # now Rs 522: what was paid covers it
      api_post "/api/v1/orders/#{o[:id]}/complete", {}, headers: pos
      expect(response).to have_http_status(:ok), response.body
      expect(json).to include(status: "closed", discount_minor: 45_000, total_minor: 52_200)
      expect(rows(o)).to eq([ [ "loyalty", 450.0, 45_000, "450 loyalty points" ] ])
      expect(points).to eq(1_555)
    end

    it "moves nothing for points used in full" do
      o = order!(burgers(4) + chai(1), customer_id: sara.id)
      api_post "/api/v1/orders/#{o[:id]}/redeem_points", { points: 900 }, headers: pos
      pay!(o, json[:total_minor])
      expect(rows(o)).to eq([ [ "loyalty", 900.0, 90_000, "900 loyalty points" ] ])
      expect(point_rows(o)).to eq([ [ "redeem", -900 ], [ "earn", 11 ] ])
      expect(points).to eq(1_111)
    end
  end

  describe "a voucher that gives nothing" do
    def batch!(**attrs)
      api_post "/api/v1/voucher_batches", { name: "Eid gift", value_kind: "fixed", value: 500, min_spend_minor: 200_000 }.merge(attrs), headers: h
      expect(response).to have_http_status(:created), response.body
      json
    end

    def voucher_on!(o, code)
      api_post "/api/v1/orders/#{o[:id]}/discounts", { voucher_code: code }, headers: pos
      expect(response).to have_http_status(:ok), response.body
      expect(json).to include(discount_minor: 50_000)
    end

    it "frees a one-use public code when its order is paid below the minimum spend" do
      batch = batch!(kind: "public", public_code: "EID500", usage_limit: 1)
      o = order!(burgers(5) + chai(1)) # Rs 2,330
      voucher_on!(o, "EID500")
      cut = save!(o, chai(7))          # Rs 560: below the Rs 2,000 the voucher needs
      expect(cut).to include(subtotal_minor: 56_000, discount_minor: 0, total_minor: 64_960)
      within(biz) { expect(VoucherBatch.find(batch[:id]).redeemed_count).to eq(1) } # still held: the order may grow again

      paid = pay!(o, 64_960)
      expect(paid[:order]).to include(status: "paid", discount_minor: 0)
      expect(paid[:order][:discounts]).to eq([])
      within(biz) do
        expect(VoucherBatch.find(batch[:id]).redeemed_count).to eq(0)
        expect(Voucher.where(voucher_batch_id: batch[:id]).pluck(:status)).to eq([ "void" ]) # the code made for that one use is retired
        expect(AuditLog.where(action: "discount", record_id: o[:id]).where("after ->> 'voucher_returned' IS NOT NULL").count).to eq(1)
      end

      # The one use is there for the next customer.
      other = order!(burgers(5))
      voucher_on!(other, "EID500")
    end

    it "gives a personal voucher back to its customer, and leaves alone one that gave part of its value" do
      batch = batch!(kind: "personal")
      api_post "/api/v1/voucher_batches/#{batch[:id]}/issue", { customer_ids: [ sara.id ], send: false }, headers: h
      expect(response).to have_http_status(:created), response.body
      code = within(biz) { Voucher.find_by!(customer_id: sara.id).code }
      o = order!(burgers(5) + chai(1), customer_id: sara.id)
      voucher_on!(o, code)
      save!(o, chai(7), customer_id: sara.id)
      pay!(o, 64_960)
      within(biz) { expect(Voucher.find_by!(code: code)).to have_attributes(status: "issued", redeemed_order_id: nil) }

      # Used for less than its value on a small order it was allowed on: that is a voucher spent, not one unused.
      small = batch!(kind: "public", public_code: "TEA500", min_spend_minor: 0)
      tea = order!(chai(2)) # Rs 160
      api_post "/api/v1/orders/#{tea[:id]}/discounts", { voucher_code: "TEA500" }, headers: pos
      expect(json).to include(discount_minor: 16_000, total_minor: 0)
      api_post "/api/v1/orders/#{tea[:id]}/complete", {}, headers: pos
      expect(response).to have_http_status(:ok), response.body
      within(biz) do
        expect(VoucherBatch.find(small[:id]).redeemed_count).to eq(1)
        expect(DiscountApplied.where(order_id: tea[:id]).pluck(:kind, :amount_minor)).to eq([ [ "voucher", 16_000 ] ])
      end
    end
  end
end
