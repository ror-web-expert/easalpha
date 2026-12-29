require "rails_helper"

# 29 Dec 2026 review, ledger-server-8, online-delivery-guests-5 and screens-ops-3: a deposit typed on a booking with
# no customer picked was saved on the reservation and counted under "Deposits held", while no payment was recorded
# anywhere (the deposit is a khata payment, which needs a customer); and PATCH could change the deposit figure of a
# booking with no money moving.
RSpec.describe "Reservations: a deposit is money that was recorded", type: :request do
  let!(:owner) { signup_business }
  let(:biz) { owner.business }
  let(:headers) { auth_headers(owner) }
  let(:starts) { (Time.current + 3.hours).change(min: 0) }
  let(:customer) do
    api_post "/api/v1/customers", { name: "Hamza", phone: "03005550001" }, headers: headers
    json
  end

  before { within(biz) { PaymentMethod.seed_defaults!(biz) unless PaymentMethod.exists? } }

  def book(body) = api_post("/api/v1/reservations", { party_size: 2, starts_at: starts.iso8601 }.merge(body), headers: headers)
  def money_rows = within(biz) { [ CustomerPayment.count, JournalEntry.count ] }

  it "refuses a deposit on a booking with no customer, with a message that says what to do, and saves nothing" do
    before = money_rows
    # The body the New reservation dialog sends for a guest who is not a customer.
    book(customer_id: nil, guest_name: "Mr Khan", deposit_minor: 200_000, deposit_method_code: "cash")
    expect(response).to have_http_status(:bad_request), response.body
    expect(json[:error][:code]).to eq("reservation.deposit_customer")
    expect(json[:error][:message]).to include("Pick a customer")
    expect(within(biz) { Reservation.count }).to eq(0)
    expect(money_rows).to eq(before)
    expect(within(biz) { WhatsappMessage.where(template_name: "reservation_confirmed").count }).to eq(0)
  end

  it "refuses a deposit with no payment method" do
    book(customer_id: customer[:id], deposit_minor: 200_000)
    expect(response).to have_http_status(:bad_request), response.body
    expect(json[:error][:code]).to eq("reservation.deposit_method")
    expect(within(biz) { Reservation.count }).to eq(0)
    expect(within(biz) { Customer.find(customer[:id]).balance_minor }).to eq(0)
  end

  it "still books a guest with no deposit, and a customer's deposit is recorded on the khata" do
    book(guest_name: "Mr Khan", deposit_minor: 0, deposit_method_code: nil)
    expect(response).to have_http_status(:created), response.body
    expect(json[:deposit_minor]).to eq(0)

    book(customer_id: customer[:id], starts_at: (starts + 1.day).iso8601, deposit_minor: 200_000, deposit_method_code: "cash")
    expect(response).to have_http_status(:created), response.body
    expect(json[:deposit_payment_id]).to be_present
    expect(within(biz) { Customer.find(customer[:id]).balance_minor }).to eq(-200_000)
    expect(within(biz) { CustomerPayment.find(json[:deposit_payment_id]).amount_minor }).to eq(200_000)
  end

  it "refuses a change to the deposit of a booking, and still saves the other fields" do
    book(customer_id: customer[:id], deposit_minor: 100_000, deposit_method_code: "cash")
    expect(response).to have_http_status(:created), response.body
    r = json
    api_patch "/api/v1/reservations/#{r[:id]}", { deposit_minor: 500_000 }, headers: headers
    expect(response).to have_http_status(:bad_request), response.body
    expect(json[:error][:code]).to eq("reservation.deposit_fixed")
    expect(within(biz) { Reservation.find(r[:id]).deposit_minor }).to eq(100_000)
    expect(within(biz) { Customer.find(customer[:id]).balance_minor }).to eq(-100_000)

    # A booking with no deposit cannot be given one by an edit either: no money would be recorded.
    book(guest_name: "Later", starts_at: (starts + 1.day).iso8601)
    plain = json
    api_patch "/api/v1/reservations/#{plain[:id]}", { deposit_minor: 50_000 }, headers: headers
    expect(response).to have_http_status(:bad_request), response.body

    # The same figure sent back (a form that sends every field) changes nothing and is accepted.
    api_patch "/api/v1/reservations/#{r[:id]}", { deposit_minor: 100_000, party_size: 6, notes: "Window" }, headers: headers
    expect(response).to have_http_status(:ok), response.body
    expect(json).to include(party_size: 6, notes: "Window", deposit_minor: 100_000)
  end

  it "leaves a booking from before the check as it was saved, and lets its other fields be changed" do
    old = within(biz) do
      Reservation.create!(branch: Branch.first, guest_name: "Old Guest", party_size: 2, starts_at: starts, ends_at: starts + 90.minutes, deposit_minor: 150_000, status: "booked")
    end
    api_patch "/api/v1/reservations/#{old.id}", { party_size: 4 }, headers: headers
    expect(response).to have_http_status(:ok), response.body
    expect(json).to include(party_size: 4, deposit_minor: 150_000, deposit_payment_id: nil)
  end
end
