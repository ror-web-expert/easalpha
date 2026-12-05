require "rails_helper"

RSpec.describe "Customer bill PDF", type: :request do
  let!(:owner) { signup_business }
  let(:biz) { owner.business }
  let(:headers) { auth_headers(owner) }
  let(:m) { build_menu!(biz) }
  let(:today) { Date.parse(today_for(biz).to_s) }

  before { within(biz) { PaymentMethod.seed_defaults!(biz) unless PaymentMethod.exists? } }

  it "says what a part-paid order's charge is, splits refunds and money paid out from adjustments, and numbers each period apart" do
    api_post "/api/v1/customers", { name: "Ali Raza", phone: "+923001112233" }, headers: headers
    cust = json
    api_post "/api/v1/orders", { order_type: "takeaway", customer_id: cust[:id], lines: [ { product_id: m[:chai].id, quantity: 4 } ], place: true }, headers: headers
    order = json
    cash = order[:total_minor] - 10_000
    api_post "/api/v1/orders/#{order[:id]}/payments", { payments: [ { method_code: "cash", amount_minor: cash }, { method_code: "khata", amount_minor: 10_000 } ] }, headers: headers
    expect(response).to have_http_status(:created), response.body
    api_post "/api/v1/orders/#{order[:id]}/refunds", { amount_minor: 2_000, method_code: "khata", reason: "Cold tea" }, headers: headers
    expect(response).to have_http_status(:created), response.body
    api_post "/api/v1/customers/#{cust[:id]}/payments", { amount_minor: 3_000, method_code: "cash", direction: "paid" }, headers: headers
    expect(response).to have_http_status(:created), response.body
    api_post "/api/v1/customers/#{cust[:id]}/adjustments", { kind: "adjustment", amount_minor: 500, reason: "Correction", effective_on: today.to_s }, headers: headers
    expect(response).to have_http_status(:created), response.body

    within(biz) do
      Branch.first.update!(address: "Shop 14, Ground Floor, Al-Hafeez Shopping Mall, Main Boulevard Gulberg III, near Hafeez Centre, opposite the petrol pump, Lahore, Punjab 54660, Pakistan " * 3)
      customer = Customer.find(cust[:id])
      bill = Customers::Bill.build(customer, from: today.beginning_of_month, to: today)
      charge = bill[:entries].find { |e| e[:kind] == "charge" }
      expect(charge[:amount_minor]).to eq(10_000)
      expect(Customers::BillPdf.charge_details(charge)).to start_with("Order #{order[:label]} (order #{Customers::BillPdf.money(order[:total_minor])}, #{Customers::BillPdf.money(cash)} paid at the till)")

      tiles = Customers::BillPdf.summary_tiles(bill).to_h
      expect(tiles).to include("Purchases" => 10_000, "Refunds" => 2_000, "Paid to you" => 3_000, "Adjustments" => 500, "Amount due" => 11_500)
      expect(tiles["Previous balance"] + tiles["Purchases"] - tiles["Payments"] - tiles["Refunds"] + tiles["Paid to you"] + tiles["Adjustments"]).to eq(bill[:closing_balance_minor])

      first_half = Customers::Bill.build(customer, from: Date.new(2026, 11, 1), to: Date.new(2026, 11, 15), items: false)
      second_half = Customers::Bill.build(customer, from: Date.new(2026, 11, 16), to: Date.new(2026, 11, 30), items: false)
      month = Customers::Bill.build(customer, from: Date.new(2026, 11, 1), to: Date.new(2026, 11, 30), items: false)
      expect([ first_half[:number], second_half[:number], month[:number] ]).to eq([ "BILL-#{customer.khata_no}-20261101-20261115", "BILL-#{customer.khata_no}-20261116-20261130", "BILL-#{customer.khata_no}-202611" ])
      expect(first_half[:filename]).not_to eq(second_half[:filename])

      pdf = Customers::BillPdf.render([ bill ])
      expect(pdf).to start_with("%PDF")
      File.binwrite(File.join(ENV["BILL_PDF_OUT"], "bill.pdf"), pdf) if ENV["BILL_PDF_OUT"].present?
    end
  end
end
