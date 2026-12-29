require "rails_helper"

# 29 Dec 2026 review of the Customer Payments screen (GET /customer_payments). The page always sends the open tab as
# direction, so totals worked out after that filter showed one side as Rs 0 and a "net" that was never a net
# (ledger-screens-2); a number typed in the search box brought that payment back whatever the tab, the dates, the
# method or the customer picked, and a phone typed the local way found nobody (ledger-screens-8, ledger-server-9).
RSpec.describe "Customer Payments list", type: :request do
  let!(:owner) { signup_business }
  let(:biz) { owner.business }
  let(:headers) { auth_headers(owner) }
  let(:today) { today_for(biz) }

  before { within(biz) { PaymentMethod.seed_defaults!(biz) unless PaymentMethod.exists? } }

  def customer!(attrs = {})
    api_post "/api/v1/customers", { name: "Rao Bilal", phone: "0349 1234567" }.merge(attrs), headers: headers
    expect(response).to have_http_status(:created), response.body
    json
  end

  def pay!(cust, amount, attrs = {})
    api_post "/api/v1/customers/#{cust[:id]}/payments", { amount_minor: amount, method_code: "cash" }.merge(attrs), headers: headers
    expect(response).to have_http_status(:created), response.body
    json[:payment]
  end

  def list(params = {})
    get "/api/v1/customer_payments", params: { from: (today - 29).to_s, to: today.to_s }.merge(params), headers: headers
    expect(response).to have_http_status(:ok), response.body
    json
  end

  describe "the cards" do
    it "show what was received, what was paid out and so the net for the period on both tabs; the rows and counts follow the tab" do
      bilal = customer!
      sana = customer!(name: "Sana Khan", phone: "0300 5556677")
      pay!(bilal, 150_000)
      pay!(sana, 50_000)
      pay!(bilal, 50_000, direction: "paid")

      received = list(direction: "received")
      expect(received[:data].map { |p| p[:direction] }).to eq(%w[received received])
      expect(received[:totals]).to eq(received_minor: 200_000, paid_minor: 50_000, count: 2, customers: 2)

      paid = list(direction: "paid")
      expect(paid[:data].map { |p| [ p[:direction], p[:amount_minor] ] }).to eq([ [ "paid", 50_000 ] ])
      expect(paid[:totals]).to eq(received_minor: 200_000, paid_minor: 50_000, count: 1, customers: 1)

      expect(list[:totals]).to eq(received_minor: 200_000, paid_minor: 50_000, count: 3, customers: 2)
    end

    it "keep to the other filters: the dates, the method, the customer and the search" do
      bilal = customer!
      sana = customer!(name: "Sana Khan", phone: "0300 5556677")
      pay!(bilal, 150_000)
      pay!(bilal, 20_000, method_code: "bank", reference: "IBFT 9")
      pay!(bilal, 30_000, direction: "paid")
      pay!(sana, 50_000)
      pay!(sana, 10_000, direction: "paid", received_on: (today - 40).to_s)

      expect(list(direction: "paid", customer_id: bilal[:id])[:totals]).to include(received_minor: 170_000, paid_minor: 30_000)
      expect(list(direction: "received", method_code: "bank")[:totals]).to include(received_minor: 20_000, paid_minor: 0)
      expect(list(direction: "received", q: "sana")[:totals]).to include(received_minor: 50_000, paid_minor: 0) # her pay-out is before the dates
      expect(list(direction: "paid", q: "sana", from: (today - 60).to_s)[:totals]).to include(received_minor: 50_000, paid_minor: 10_000)
    end
  end

  describe "the search box" do
    it "finds a payment by its number only inside the tab, the dates, the method and the customer picked" do
      bilal = customer!
      sana = customer!(name: "Sana Khan", phone: "0300 5556677")
      number = pay!(bilal, 200_000)[:number]

      expect(list(direction: "received", q: number.to_s)[:data].map { |p| p[:number] }).to eq([ number ])
      on_paid_tab = list(direction: "paid", q: number.to_s)
      expect(on_paid_tab[:data]).to eq([])
      expect(on_paid_tab[:totals]).to include(count: 0, customers: 0)
      expect(list(direction: "received", q: number.to_s, from: (today - 400).to_s, to: (today - 300).to_s)[:data]).to eq([])
      expect(list(direction: "received", q: number.to_s, customer_id: sana[:id])[:data]).to eq([])
      expect(list(direction: "received", q: number.to_s, method_code: "bank")[:data]).to eq([])
    end

    it "finds a customer's payments by the phone as people type it, as the customer search does" do
      bilal = customer!
      expect(bilal[:phone]).to eq("+923491234567")
      customer!(name: "Sana Khan", phone: "0300 5556677")
      pay!(bilal, 200_000)

      [ "0349", "03491234567", "0349 1234567", "+923491234567", "923491234567", "349123" ].each do |typed|
        expect(list(direction: "received", q: typed)[:data].map { |p| p[:customer_name] }).to eq([ "Rao Bilal" ]), "typed #{typed.inspect}"
      end
      expect(list(direction: "received", q: "0300")[:data]).to eq([]) # Sana has paid nothing
    end

    it "still finds by name, khata number and reference, and an archived customer's payments stay findable" do
      bilal = customer!(member_no: "R-17")
      pay!(bilal, 5_000, method_code: "bank", reference: "CHQ-77")
      expect(list(q: "rao")[:data].size).to eq(1)
      expect(list(q: "bilal rao")[:data].size).to eq(1)
      expect(list(q: "CHQ-77")[:data].size).to eq(1)
      expect(list(q: "##{bilal[:khata_no]}")[:data].size).to eq(1)
      expect(list(q: "R-17")[:data].size).to eq(1)
      expect(list(q: "zzz")[:data]).to eq([])

      within(biz) { Customer.find(bilal[:id]).update_columns(archived_at: Time.current, status: "deactivated") }
      expect(list(q: "rao")[:data].size).to eq(1)
    end
  end
end
