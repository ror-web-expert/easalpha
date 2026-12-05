require "rails_helper"

# The Z report's SALES block adds up (5 Dec 2026): Net sales held delivery charges with no Delivery row, and the Tax
# row held tax already inside inclusive prices, so it counted that tax twice. It now names the business, branch, till
# and shift, and the payment methods by name.
RSpec.describe Shifts::ZReport, type: :request do
  let!(:owner) { signup_business }
  let(:biz) { owner.business }
  let!(:m) { build_menu!(biz) } # Chai Rs 80 with 16% on top
  let(:headers) { auth_headers(owner) }
  let(:device) { within(biz) { Device.create!(branch: Branch.first, name: "Front till", kind: "till", paired_at: Time.current, code: "T1") } }
  let(:cashier) { add_member!(biz, "cashier", pin: "1111") }
  let(:pos) { auth_headers(cashier, app: "pos", device: device) }
  let(:lassi) do
    within(biz) do
      inclusive = TaxRate.create!(name: "GST 16% incl.", rate: 16, inclusive: true, authority: "pra")
      Product.create!(category: Category.first, name: "Lassi", base_price_minor: 11_600, tax_rate: inclusive)
    end
  end

  before { within(biz) { PaymentMethod.seed_defaults!(biz) unless PaymentMethod.exists? } }

  def pay!(body, payments)
    api_post "/api/v1/orders", body.merge(place: true), headers: pos
    expect(response).to have_http_status(:created), response.body
    o = json
    api_post "/api/v1/orders/#{o[:id]}/payments", { payments: payments.call(o[:total_minor]) }, headers: pos
    expect(response).to have_http_status(:created), response.body
    o
  end

  it "adds up Gross - Discounts + Service + Delivery + tax on top + Rounding + Tips to Net, and says whose report it is" do
    api_post "/api/v1/shifts", { opening_cash_minor: 0 }, headers: pos
    expect(response).to have_http_status(:created), response.body
    shift = json
    pay!({ order_type: "takeaway", lines: [ { product_id: m[:chai].id }, { product_id: lassi.id } ] }, ->(t) { [ { method_code: "cash", amount_minor: t, tendered_minor: t } ] })
    pay!({ order_type: "takeaway", delivery_charge_minor: 15_000, lines: [ { product_id: lassi.id } ] }, ->(t) { [ { method_code: "bank", amount_minor: t, reference: "TRX-9" } ] })

    get "/api/v1/shifts/#{shift[:id]}/z_report", headers: headers
    s = json[:sales]
    expect(s[:delivery_minor]).to eq(15_000)
    expect(s[:tax_inclusive_minor]).to eq(2 * 1_600)  # Rs 16 inside each Rs 116 lassi
    expect(s[:tax_exclusive_minor]).to eq(1_280)      # 16% on the Rs 80 chai
    expect(s[:tax_minor]).to eq(s[:tax_inclusive_minor] + s[:tax_exclusive_minor])
    expect(s[:gross_minor] - s[:discount_minor] + s[:service_charge_minor] + s[:delivery_minor] + s[:tax_exclusive_minor] + s[:rounding_minor] + s[:tips_minor]).to eq(s[:net_minor])
    expect(json[:business_name]).to eq("Karachi Grill")
    expect(json[:branch_name]).to eq(within(biz) { Branch.first.name })
    expect(json[:till]).to eq("Front till")
    expect(json[:shift_number]).to eq(1)
    expect(json[:by_payment_method].keys.map(&:to_s)).to contain_exactly("cash", "bank")
    expect(json[:payment_method_names]).to eq({ cash: "Cash", bank: "Bank transfer" })

    api_post "/api/v1/shifts/#{shift[:id]}/close", { counted_cash_minor: 0, count_detail: {} }, headers: pos
    expect(response).to have_http_status(:ok), response.body
    # The branch's next shift that day is number 2.
    within(biz) do
      later = Shift.create!(branch: Branch.first, cashier_membership_id: owner.id, business_day: Shift.find(shift[:id]).business_day, opened_at: Time.current)
      expect(described_class.number(later)).to eq(2)
    end
  end
end
