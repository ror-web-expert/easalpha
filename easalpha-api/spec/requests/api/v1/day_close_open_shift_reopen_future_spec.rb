require "rails_helper"

# Day close, 29 Dec 2026 review: a shift opened on an earlier day and still open did not block the lock and was not
# force-closed; a reopened day kept showing the summary stored at its last lock; and a day that has not started
# could be locked, which refused every sale the next morning.
RSpec.describe "Day close: earlier open shifts, a reopened day and a day not started", type: :request do
  let!(:owner) { signup_business }
  let(:biz) { owner.business }
  let!(:m) { build_menu!(biz) }
  let(:cashier) { add_member!(biz, "cashier", pin: "1111") }
  let(:till) { within(biz) { Device.create!(branch: Branch.first, name: "Till 1", kind: "till", paired_at: Time.current, code: "DT1") } }
  let(:zone) { Time.find_zone("Asia/Karachi") }

  before { within(biz) { PaymentMethod.seed_defaults!(biz) unless PaymentMethod.exists? } }

  def pos = auth_headers(cashier, app: "pos", device: till)
  def admin = auth_headers(owner)

  def cash_sale!(as:, product: m[:chai])
    api_post "/api/v1/orders", { order_type: "walk_in", lines: [ { product_id: product.id } ], place: true }, headers: as
    expect(response).to have_http_status(:created), response.body
    o = json
    api_post "/api/v1/orders/#{o[:id]}/payments", { payments: [ { method_code: "cash", amount_minor: o[:total_minor], tendered_minor: o[:total_minor] } ] }, headers: as
    expect(response).to have_http_status(:created), response.body
    o
  end

  def status(day)
    get "/api/v1/day_close?business_day=#{day}", headers: admin
    expect(response).to have_http_status(:ok), response.body
    json
  end

  describe "a shift opened on an earlier day and still open" do
    let!(:shift) do
      travel_to(zone.local(2026, 12, 20, 13, 0)) do
        api_post "/api/v1/shifts", { opening_cash_minor: 0 }, headers: pos
        expect(response).to have_http_status(:created), response.body
        json
      end
    end

    it "blocks the lock of the day it is still taking money on, and is listed as open" do
      travel_to(zone.local(2026, 12, 21, 13, 0)) do
        cash_sale!(as: pos)
        st = status("2026-12-21")
        expect(st[:ready]).to be(false)
        expect(st[:shifts]).to include(total: 1, open: 1)
        expect(st[:summary][:shifts].map { |s| s.slice(:id, :status) }).to eq([ { id: shift[:id], status: "open" } ])

        api_post "/api/v1/day_close/lock", { business_day: "2026-12-21" }, headers: admin
        expect(response).to have_http_status(:conflict), response.body
        expect(json.dig(:error, :code)).to eq("day.not_ready")
        expect(json.dig(:error, :message)).to include("1 open shift(s)")
        within(biz) { expect(DayClose.locked?(Branch.first.id, Date.new(2026, 12, 21))).to be(false) }

        # Closed properly, the day locks; the shift stays listed under its own day.
        api_post "/api/v1/shifts/#{shift[:id]}/close", { counted_cash_minor: 9_280 }, headers: pos
        expect(response).to have_http_status(:ok), response.body
        expect(status("2026-12-21")).to include(ready: true, shifts: { total: 0, open: 0, unsettled: 0 })
        api_post "/api/v1/day_close/lock", { business_day: "2026-12-21" }, headers: admin
        expect(response).to have_http_status(:ok), response.body
        expect(json[:locked]).to be(true)
      end
    end

    it "is closed by a forced lock, as the day's own open shifts are" do
      travel_to(zone.local(2026, 12, 21, 13, 0)) do
        cash_sale!(as: pos)
        api_post "/api/v1/day_close/lock", { business_day: "2026-12-21", force: true }, headers: admin
        expect(response).to have_http_status(:ok), response.body
        within(biz) do
          s = Shift.find(shift[:id])
          expect(s.status).to eq("force_closed")
          expect(s.counted_cash_minor).to eq(9_280)
        end
      end
    end

    it "does not hold up a day before it was opened" do
      travel_to(zone.local(2026, 12, 21, 13, 0)) do
        expect(status("2026-12-19")).to include(ready: true, shifts: { total: 0, open: 0, unsettled: 0 })
      end
    end
  end

  it "shows a reopened day as it stands now, and the stored summary again once it is locked" do
    travel_to(zone.local(2026, 12, 21, 13, 0)) do
      cash_sale!(as: admin) # Rs 92.80
      api_post "/api/v1/day_close/lock", { business_day: "2026-12-21" }, headers: admin
      expect(response).to have_http_status(:ok), response.body
      expect(json[:summary]).to include(net_sales_minor: 9_280, orders: 1, by_payment_method: { cash: 9_280 })

      api_post "/api/v1/day_close/reopen", { business_day: "2026-12-21", reason: "late table" }, headers: admin
      expect(response).to have_http_status(:ok), response.body
      cash_sale!(as: admin, product: m[:burger]) # Rs 522
      st = status("2026-12-21")
      expect(st[:locked]).to be(false)
      expect(st[:reopened_at]).to be_present
      expect(st[:summary]).to include(net_sales_minor: 61_480, orders: 2, paid: 2, by_payment_method: { cash: 61_480 })

      # Locked again, the page shows what was stored at that lock, whatever is written afterwards.
      api_post "/api/v1/day_close/lock", { business_day: "2026-12-21" }, headers: admin
      expect(response).to have_http_status(:ok), response.body
      within(biz) { DayClose.find_by!(business_day: Date.new(2026, 12, 21)).update_columns(summary: { "orders" => 99 }) }
      expect(status("2026-12-21")[:summary]).to eq(orders: 99)
    end
  end

  describe "a day that has not started" do
    it "cannot be locked: after midnight the business day is still yesterday" do
      travel_to(zone.local(2026, 12, 29, 19, 0)) { cash_sale!(as: admin) }
      travel_to(zone.local(2026, 12, 30, 0, 30)) do
        expect(today_for(biz)).to eq(Date.new(2026, 12, 29))
        api_post "/api/v1/day_close/lock", { business_day: "2026-12-30" }, headers: admin
        expect(response).to have_http_status(:bad_request), response.body
        expect(json.dig(:error, :code)).to eq("day.not_started")
        expect(json.dig(:error, :message)).to eq("30 Dec 2026 has not started yet. The business day is still 29 Dec 2026: lock that day.")
        api_post "/api/v1/day_close/lock", { business_day: "2027-01-15", force: true }, headers: admin
        expect(response).to have_http_status(:bad_request), response.body
        within(biz) { expect(DayClose.count).to eq(0) }

        api_post "/api/v1/day_close/lock", { business_day: "2026-12-29" }, headers: admin
        expect(response).to have_http_status(:ok), response.body
        expect(json[:locked]).to be(true)
      end
      # The next morning trades.
      travel_to(zone.local(2026, 12, 30, 9, 0)) { cash_sale!(as: admin) }
    end

    it "can still be reopened when it was locked before this rule" do
      travel_to(zone.local(2026, 12, 30, 0, 30)) do
        within(biz) { DayClose.create!(branch: Branch.first, business_day: Date.new(2026, 12, 30), locked_at: Time.current, locked_by_membership_id: owner.id, summary: {}) }
        api_post "/api/v1/day_close/reopen", { business_day: "2026-12-30", reason: "locked by mistake" }, headers: admin
        expect(response).to have_http_status(:ok), response.body
        expect(json[:locked]).to be(false)
      end
    end
  end
end
