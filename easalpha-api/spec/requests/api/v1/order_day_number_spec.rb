require "rails_helper"

# The owner's request of 30 Dec 2026: the daily number starts at 1 every day, so #6 alone does not say which day. Every
# placed order carries a number with its day: the business day as day, month and year, then the day's serial
# (281226-6), with the branch code first where the business has several branches (MAIN-281226-6). It is the receipt
# number too. Until this date the receipt number was year first with the branch in the middle (261228-MAIN-6), given
# only at payment, and no screen showed it.
RSpec.describe "The order's day number", type: :request do
  let!(:owner) { signup_business(name: "Day Number Grill") }
  let(:biz) { owner.business }
  let(:headers) { auth_headers(owner) }
  let!(:m) { build_menu!(biz) }
  let(:day) { today_for(biz) }
  let(:stamp) { day.strftime("%d%m%y") }

  def place!(extra = {})
    api_post "/api/v1/orders", { order_type: "takeaway", place: true, lines: [ { product_id: m[:chai].id } ] }.merge(extra), headers: headers
    expect(response).to have_http_status(:created), response.body
    json
  end

  def pay!(order)
    api_post "/api/v1/orders/#{order[:id]}/payments", { payments: [ { method_code: "cash", amount_minor: order[:total_minor], tendered_minor: order[:total_minor] } ] }, headers: headers
    expect(response).to have_http_status(:ok).or have_http_status(:created)
    json
  end

  it "is on an order from the moment it is placed, before it is paid, and is its receipt number once paid" do
    first = place!
    second = place!
    expect(first).to include(serial: 1, label: "#1", day_number: "#{stamp}-1", receipt_number: nil)
    expect(second).to include(day_number: "#{stamp}-2")

    get "/api/v1/orders", headers: headers
    expect(json[:data].map { |o| o[:day_number] }).to contain_exactly("#{stamp}-1", "#{stamp}-2")

    paid = pay!(second)
    expect(paid[:receipt]).to include(receipt_number: "#{stamp}-2", day_number: "#{stamp}-2")
    get "/api/v1/orders/#{second[:id]}", headers: headers
    expect(json).to include(day_number: "#{stamp}-2", receipt_number: "#{stamp}-2")
  end

  it "has none before the order is placed" do
    api_post "/api/v1/orders", { order_type: "takeaway", lines: [ { product_id: m[:chai].id } ] }, headers: headers
    expect(response).to have_http_status(:created)
    expect(json).to include(serial: nil, day_number: nil)
  end

  it "tells the same serial of two days apart, and the search finds each by its number, paid or not" do
    # Yesterday's first order: placed, then moved to the day before with the day's counter, as if rung up then.
    yesterday = place!
    within(biz) do
      Order.find(yesterday[:id]).update_columns(business_day: day - 1)
      OrderSerial.where(business_day: day).delete_all
    end
    get "/api/v1/orders/#{yesterday[:id]}", headers: headers
    yesterday = json
    today = place!
    expect(yesterday[:serial]).to eq(1)
    expect(today[:serial]).to eq(1)
    expect(yesterday[:day_number]).to eq("#{(day - 1).strftime('%d%m%y')}-1")
    expect(today[:day_number]).to eq("#{stamp}-1")

    # Not paid: no receipt number yet, found by its day and serial; the day filter of the list does not hide it.
    get "/api/v1/orders", params: { q: yesterday[:day_number], business_day: day.to_s }, headers: headers
    expect(json[:data].map { |o| o[:id] }).to eq([ yesterday[:id] ])
    get "/api/v1/orders", params: { q: today[:day_number] }, headers: headers
    expect(json[:data].map { |o| o[:id] }).to eq([ today[:id] ])
    get "/api/v1/orders", params: { q: "#{stamp}-9" }, headers: headers
    expect(json[:data]).to be_empty
    get "/api/v1/orders", params: { q: "321326-1" }, headers: headers # not a date: no error, nothing found
    expect(response).to have_http_status(:ok)
    expect(json[:data]).to be_empty
  end

  it "puts the branch code first where the business has several branches" do
    within(biz) { Branch.create!(name: "North", code: "NORTH") }
    code = within(biz) { Branch.order(:created_at).first.code }
    order = place!
    expect(order[:day_number]).to eq("#{code}-#{stamp}-1")
    paid = pay!(order)
    expect(paid[:receipt][:receipt_number]).to eq("#{code}-#{stamp}-1")
    get "/api/v1/orders", params: { q: "#{code.downcase}-#{stamp}-1" }, headers: headers
    expect(json[:data].map { |o| o[:id] }).to eq([ order[:id] ])
  end

  it "keeps a receipt number printed in the old form: shown as it was printed and still found by it" do
    order = pay!(place!)[:order]
    old = "#{day.strftime('%y%m%d')}-B1-1"
    within(biz) { Order.find(order[:id]).update_columns(receipt_number: old) }
    get "/api/v1/orders/#{order[:id]}", headers: headers
    expect(json).to include(receipt_number: old, day_number: old)
    get "/api/v1/orders", params: { q: old }, headers: headers
    expect(json[:data].map { |o| o[:id] }).to eq([ order[:id] ])
  end
end
