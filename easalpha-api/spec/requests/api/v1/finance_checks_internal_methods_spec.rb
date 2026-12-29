require "rails_helper"

# 29 Dec 2026 review: the canteen's internal methods (the company subsidy) move no payment account by design: the
# payment goes to the journal only. The integrity check, the day reconciliation and the Combined Ledger's "Ledger
# minus Orders" left out khata but not these, so every subsidised meal read as a payment that was never posted.
RSpec.describe "Finance checks and the canteen's internal methods", type: :request do
  let!(:owner) { signup_business(name: "Steel Works Mess") }
  let(:biz) { owner.business }
  let!(:m) { build_menu!(biz) }
  let(:headers) { auth_headers(owner) }
  let(:today) { today_for(biz) }
  let(:kiosk) { within(biz) { Device.create!(branch: Branch.first, name: "Kiosk 1", kind: "kiosk", paired_at: Time.current, code: "Q1") } }
  let(:lunch) { within(biz) { MealSession.create!(branch: Branch.first, name: "Lunch", starts_at: "02:01", ends_at: "02:00") } }

  before do
    within(biz) do
      PaymentMethod.seed_defaults!(biz) unless PaymentMethod.exists?
      Employee.create!(name: "Akbar Ali", phone: "+923001112233", cnic: "35202-1234567-1", base_salary_minor: 3_000_000, pay_frequency: "monthly", fingerprint_id: "FP-001",
                       fingerprint_enrolled: true, fingerprint_enrolled_at: Time.current)
    end
    api_patch "/api/v1/settings", { values: { "modules.canteen" => true } }, headers: headers
    expect(response).to have_http_status(:ok), response.body
  end

  # A Rs 522 burger: Rs 200 on the worker's account, Rs 322 on the company subsidy.
  def claim_meal!
    api_post "/api/v1/canteen/plans", { meal_session_id: lunch.id, plan_date: today.to_s, items: [ { product_id: m[:burger].id, planned_qty: 100, worker_price_minor: 20_000 } ], publish: true }, headers: headers
    expect(response).to have_http_status(:ok), response.body
    api_post "/api/v1/canteen/claims", { id: SecureRandom.uuid, fingerprint_id: "FP-001", meal_plan_item_id: json[:items].first[:id], token_label: "Q1-001" }, headers: device_headers(kiosk)
    expect(response).to have_http_status(:created), response.body
    json
  end

  def cash_sale!
    api_post "/api/v1/orders", { order_type: "walk_in", lines: [ { product_id: m[:chai].id } ], place: true }, headers: headers
    expect(response).to have_http_status(:created), response.body
    api_post "/api/v1/orders/#{json[:id]}/payments", { payments: [ { method_code: "cash", amount_minor: json[:total_minor], tendered_minor: json[:total_minor] } ] }, headers: headers
    expect(response).to have_http_status(:created), response.body
  end

  it "a subsidised meal is no posting fault in the integrity check, the reconciliation or the Combined Ledger" do
    claim = claim_meal!
    expect(claim[:company_share_minor]).to eq(32_200)
    within(biz) do
      subsidy = Order.find(claim[:order_id]).payments.find { |p| p.payment_method.internal }
      expect(subsidy.amount_minor).to eq(32_200)
      expect(AccountEntry.where(ref_table: "payments", ref_id: subsidy.id).count).to eq(0) # journal only, as designed
    end

    get "/api/v1/finance/integrity?from=#{today}&to=#{today}", headers: headers
    expect(json[:issues]).to eq([])
    expect(json[:ok]).to be(true)

    get "/api/v1/finance/reconciliation?business_day=#{today}", headers: headers
    expect(json).to include(payments_minor: 52_200, khata_minor: 20_000, internal_minor: 32_200, expected_posted_minor: 0, posted_minor: 0, difference_minor: 0, balanced: true)

    get "/api/v1/finance/account_ledger?from=#{today}&to=#{today}", headers: headers
    expect(json[:totals]).to include(order_payments_minor: 0, paid_orders_minor: 0, ledger_minus_orders_minor: 0)
  end

  it "still counts a money sale of the same day, and a cancelled meal's subsidy refund is not expected in the ledger" do
    claim = claim_meal!
    cash_sale! # Rs 92.80 cash, posted to the drawer or cash account
    api_post "/api/v1/canteen/claims/#{claim[:id]}/cancel", { reason: "wrong tray" }, headers: headers
    expect(response).to have_http_status(:ok), response.body
    within(biz) { expect(Refund.where(order_id: claim[:order_id]).sum(:amount_minor)).to eq(52_200) }

    get "/api/v1/finance/reconciliation?business_day=#{today}", headers: headers
    expect(json).to include(expected_posted_minor: 9_280, posted_minor: 9_280, difference_minor: 0, refunds_minor: 52_200, khata_refunds_minor: 20_000, internal_refunds_minor: 32_200,
                            posted_refunds_minor: 0, refund_difference_minor: 0, balanced: true)

    get "/api/v1/finance/integrity?from=#{today}&to=#{today}", headers: headers
    expect(json[:issues]).to eq([])

    get "/api/v1/finance/account_ledger?from=#{today}&to=#{today}", headers: headers
    expect(json[:totals]).to include(order_payments_minor: 9_280, paid_orders_minor: 9_280, ledger_minus_orders_minor: 0)
  end

  it "a money payment that was never posted is still reported" do
    cash_sale!
    within(biz) { AccountEntry.where(kind: "order_payment").delete_all }
    get "/api/v1/finance/integrity?from=#{today}&to=#{today}", headers: headers
    expect(json[:ok]).to be(false)
    expect(json[:issues].map { |i| i[:kind] }).to eq([ "payment_not_posted" ])
  end
end
