require "rails_helper"

# Owner's report, 5 Dec 2026: with Charge tax switched off the paid receipt still said TAX INVOICE, printed the NTN,
# STRN and PRA POS ID, and carried a PRA invoice number and QR, because every paid order of a registered branch was
# still submitted to the authority. Also the receipt's method names and its account balance as of the sale.
RSpec.describe "Receipts without tax, method names and the account balance", type: :request do
  include ActiveJob::TestHelper
  let!(:owner) { signup_business }
  let(:biz) { owner.business }
  let!(:m) { build_menu!(biz) } # Chai Rs 80, 16% on top
  let(:headers) { auth_headers(owner) }

  before do
    within(biz) do
      PaymentMethod.seed_defaults!(biz) unless PaymentMethod.exists?
      Branch.first.update!(tax_registration: { "authority" => "pra", "ntn" => "1234567-8", "strn" => "32-77-8761-234-56", "pos_id" => "POS-1" })
    end
  end

  def sale(payments:, customer_id: nil, quantity: 1)
    api_post "/api/v1/orders", { order_type: "takeaway", customer_id: customer_id, lines: [ { product_id: m[:chai].id, quantity: quantity } ], place: true }, headers: headers
    o = json
    api_post "/api/v1/orders/#{o[:id]}/payments", { payments: payments.call(o[:total_minor]) }, headers: headers
    expect(response).to have_http_status(:created), response.body
    o
  end

  describe "with tax switched off" do
    before { Setting.write!(biz, { "tax.enabled" => false }) }

    it "sends nothing to the authority and the receipt carries no registration or tax invoice" do
      o = sale(payments: ->(total) { [ { method_code: "cash", amount_minor: total } ] })
      expect(o[:tax_minor]).to eq(0)
      expect(enqueued_jobs.map { |j| j["job_class"] }).not_to include("TaxInvoiceSyncJob")
      within(biz) { expect(TaxInvoice.count).to eq(0) }
      get "/api/v1/orders/#{o[:id]}/receipt", headers: headers
      expect(json[:branch][:tax_registration]).to be_nil
      expect(json[:tax_invoice]).to eq({ number: nil, qr: nil, status: "not_taxed" })
      expect(json[:totals][:tax_lines]).to eq([])
    end

    it "never submits an invoice already queued for an order without tax, and hides it on the receipt" do
      o = sale(payments: ->(total) { [ { method_code: "cash", amount_minor: total } ] })
      inv = within(biz) { TaxInvoice.create!(order_id: o[:id], branch: Branch.first, authority: "pra", request_payload: {}, status: "queued") }
      perform_enqueued_jobs { TaxInvoiceSyncJob.perform_later(inv.id) }
      expect(inv.reload.status).to eq("skipped")
      expect(inv.invoice_number).to be_nil
      get "/api/v1/orders/#{o[:id]}/receipt", headers: headers
      expect(json[:tax_invoice][:status]).to eq("not_taxed")
    end

    it "drops the tax queue from the dashboard and counts the tax step of the checklist as done" do
      get "/api/v1/reports/dashboard", headers: headers
      expect(json[:tax_enabled]).to be(false)
      expect(json[:checklist].find { |i| i[:key] == "tax" }[:done]).to be(true)
      get "/api/v1/tax_invoices/summary", headers: headers
      expect(json[:tax_enabled]).to be(false)
    end
  end

  it "still invoices a taxed sale with the registration on its receipt while tax is on" do
    o = sale(payments: ->(total) { [ { method_code: "cash", amount_minor: total } ] })
    expect(o[:tax_minor]).to be_positive
    get "/api/v1/orders/#{o[:id]}/receipt", headers: headers
    expect(json[:branch][:tax_registration]).to include(ntn: "1234567-8", pos_id: "POS-1")
    expect(json[:tax_invoice][:status]).to eq("queued")
    get "/api/v1/reports/dashboard", headers: headers
    expect(json[:tax_enabled]).to be(true)
    expect(json[:checklist].find { |i| i[:key] == "tax" }[:done]).to be(false)
  end

  it "names each payment method on the receipt (Bank transfer, EasyPaisa), keeping the code for the till" do
    o = sale(payments: ->(total) { [ { method_code: "bank", amount_minor: total - 1_000, reference: "TRX-1" }, { method_code: "easypaisa", amount_minor: 1_000, reference: "EP-1" } ] })
    get "/api/v1/orders/#{o[:id]}/receipt", headers: headers
    expect(json[:payments].map { |p| [ p[:method], p[:method_name] ] }).to contain_exactly([ "bank", "Bank transfer" ], [ "easypaisa", "EasyPaisa" ])
  end

  it "prints the account balance as of the sale, not the balance on the day of a reprint" do
    api_post "/api/v1/customers", { name: "Sadia Akhtar", phone: "+923001234567" }, headers: headers
    cid = json[:id]
    first = sale(customer_id: cid, payments: ->(total) { [ { method_code: "khata", amount_minor: total } ] })
    get "/api/v1/orders/#{first[:id]}/receipt", headers: headers
    expect(json[:khata]).to include(balance_minor: first[:total_minor])
    # A second sale and then a payment that leaves an advance: the first receipt keeps its own balance.
    second = sale(customer_id: cid, quantity: 2, payments: ->(total) { [ { method_code: "khata", amount_minor: total } ] })
    api_post "/api/v1/customers/#{cid}/payments", { amount_minor: first[:total_minor] + second[:total_minor] + 50_000, method_code: "cash" }, headers: headers
    expect(response).to have_http_status(:created), response.body
    get "/api/v1/orders/#{first[:id]}/receipt", headers: headers
    expect(json[:khata]).to include(balance_minor: first[:total_minor])
    get "/api/v1/orders/#{second[:id]}/receipt", headers: headers
    expect(json[:khata]).to include(balance_minor: first[:total_minor] + second[:total_minor])
    within(biz) { expect(Customer.find(cid).balance_minor).to eq(-50_000) }
  end
end
