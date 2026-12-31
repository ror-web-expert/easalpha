require "rails_helper"

# Khata audit of 30 Dec 2026, findings 01 and 05. A bank payment was saved with no reference (receipt #4, Rs 1,500), and
# the same bank reference was accepted on two receipts (#2 and #3, Rs 125 each), so one transfer was booked twice.
# Money through a bank, card, wallet or QR now needs its reference, and a reference already on a receipt is refused
# with that receipt named, unless someone who may adjust accounts says it is other money.
RSpec.describe "The reference of a khata payment", type: :request do
  let!(:owner) { signup_business }
  let(:biz) { owner.business }
  let(:headers) { auth_headers(owner) }
  let(:ali) { within(biz) { Customer.create!(name: "Ali Raza", phone: "+923001000011", credit_limit_minor: 1_000_000, balance_minor: 500_000) } }
  let(:sara) { within(biz) { Customer.create!(name: "Sara Khan", phone: "+923001000012", credit_limit_minor: 1_000_000, balance_minor: 500_000) } }

  before { within(biz) { PaymentMethod.seed_defaults!(biz) unless PaymentMethod.exists? } }

  def receive!(customer, amount, method, hdrs: headers, **body)
    api_post "/api/v1/customers/#{customer.id}/payments", { amount_minor: amount, method_code: method }.merge(body), headers: hdrs
  end

  it "takes cash with no reference" do
    receive!(ali, 10_000, "cash")
    expect(response).to have_http_status(:created), response.body
  end

  it "refuses a bank, card or wallet payment with no reference and changes nothing" do
    %w[bank card easypaisa].each do |code|
      receive!(ali, 150_000, code, reference: "  ")
      expect(response).to have_http_status(:bad_request), response.body
      expect(json[:error][:code]).to eq("khata.reference_required")
    end
    expect(within(biz) { [ ali.reload.balance_minor, CustomerPayment.count ] }).to eq([ 500_000, 0 ])
  end

  it "refuses a reference that is already on a receipt, for any customer, and names that receipt" do
    receive!(ali, 12_500, "bank", reference: "SIM-KHATA-301226-125")
    expect(response).to have_http_status(:created), response.body
    first = json[:payment][:number]

    receive!(sara, 12_500, "bank", reference: " sim-khata-301226-125 ")
    expect(response).to have_http_status(:conflict), response.body
    expect(json[:error][:code]).to eq("khata.reference_used")
    expect(json[:error][:message]).to include("receipt ##{first}", "Ali Raza")
    expect(within(biz) { [ sara.reload.balance_minor, CustomerPayment.count ] }).to eq([ 500_000, 1 ])
  end

  it "takes the same reference again when someone who may adjust accounts says it is other money, and records it" do
    receive!(ali, 12_500, "bank", reference: "TRX-9")
    receive!(sara, 12_500, "bank", reference: "TRX-9", same_reference: true)
    expect(response).to have_http_status(:created), response.body
    expect(within(biz) { AuditLog.where(action: "approve").pluck(:after).any? { |a| a["same_reference"] == "TRX-9" } }).to be(true)
  end

  it "asks a cashier for a manager's PIN before the same reference goes on a second receipt" do
    cashier = add_member!(biz, "cashier")
    add_member!(biz, "manager", pin: "4821")
    receive!(ali, 12_500, "bank", reference: "TRX-10")
    receive!(sara, 12_500, "bank", reference: "TRX-10", same_reference: true, hdrs: auth_headers(cashier))
    expect(response).to have_http_status(:forbidden), response.body
    expect(within(biz) { CustomerPayment.count }).to eq(1)

    receive!(sara, 12_500, "bank", reference: "TRX-10", same_reference: true, approver_pin: "4821", approval_codes: [ "khata.adjust" ], hdrs: auth_headers(cashier))
    expect(response).to have_http_status(:created), response.body
  end
end
