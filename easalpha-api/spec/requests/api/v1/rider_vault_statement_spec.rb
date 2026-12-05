require "rails_helper"

RSpec.describe "Rider Vault statement over a date range", type: :request do
  let!(:owner) { signup_business }
  let(:biz) { owner.business }
  let(:headers) { auth_headers(owner) }

  before { within(biz) { PaymentMethod.seed_defaults!(biz) unless PaymentMethod.exists? } }

  it "starts the running balance from what the rider held before the range and ends on what the rider held at its end" do
    api_post "/api/v1/riders", { name: "Bilal", phone: "03111111111", vehicle: "bike" }, headers: headers
    rider = json
    today = Date.parse(today_for(biz).to_s)
    move = lambda do |kind, amount, day|
      api_post "/api/v1/riders/#{rider[:id]}/float", { kind: kind, amount_minor: amount }, headers: headers
      expect(response).to have_http_status(:created)
      within(biz) { RiderCashMovement.find(json[:movement][:id]).update_columns(business_day: day, occurred_at: day.to_time + 12.hours) }
    end
    move.call("issue", 200_000, today - 10)
    move.call("spend", 30_000, today - 9)
    move.call("issue", 50_000, today - 3)
    move.call("return", 20_000, today - 2)
    move.call("issue", 10_000, today)

    get "/api/v1/riders/#{rider[:id]}/statement", params: { from: (today - 3).to_s, to: (today - 2).to_s }, headers: headers
    expect(json[:opening_minor]).to eq(170_000)
    expect(json[:rows].map { |r| r[:balance_minor] }).to eq([ 220_000, 200_000 ])
    expect(json[:closing_minor]).to eq(200_000)

    get "/api/v1/riders/#{rider[:id]}/statement", headers: headers
    expect(json[:opening_minor]).to eq(0)
    expect(json[:closing_minor]).to eq(210_000)
    expect(json[:float_minor]).to eq(210_000)

    within(biz) { RiderCashMovement.create!(rider_id: rider[:id], kind: "settle", amount_minor: 210_000, business_day: today, occurred_at: Time.current) }
    get "/api/v1/riders/#{rider[:id]}/statement", params: { from: (today + 1).to_s, to: (today + 1).to_s }, headers: headers
    expect(json[:opening_minor]).to eq(0)
    expect(json[:rows]).to be_empty
  end
end
