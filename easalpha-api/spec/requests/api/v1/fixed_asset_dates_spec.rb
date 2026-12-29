require "rails_helper"

# 29 Dec 2026 review: a fixed asset's purchase, depreciation and disposal took any date. They posted money and
# vouchers on a locked day and on days still to come, which a manual voucher is refused for, and a second
# depreciation run booked a month before it had passed.
RSpec.describe "Fixed assets: dates", type: :request do
  let!(:owner) { signup_business }
  let(:biz) { owner.business }
  let(:headers) { auth_headers(owner) }
  let(:zone) { Time.find_zone("Asia/Karachi") }
  let(:today) { Date.new(2026, 12, 29) }
  let(:cash) { within(biz) { PaymentAccount.find_by!(kind: "cash") } }
  let(:equipment) { within(biz) { Finance::Chart.seed!; GlAccount.find_by!(code: "1510") } }

  before { within(biz) { PaymentMethod.seed_defaults!(biz) unless PaymentMethod.exists? } }
  around { |ex| travel_to(zone.local(2026, 12, 29, 13, 0)) { ex.run } }

  def register!(name:, purchased_on:, paid_from: "capital", cost_minor: 1_200_000, months: 12)
    api_post "/api/v1/finance/fixed_assets", { name: name, gl_account_id: equipment.id, cost_minor: cost_minor, salvage_minor: 0, purchased_on: purchased_on.to_s, useful_life_months: months, paid_from: paid_from }, headers: headers
  end

  def lock!(day)
    api_post "/api/v1/day_close/lock", { business_day: day.to_s }, headers: headers
    expect(response).to have_http_status(:ok), response.body
  end

  def postings = within(biz) { [ FixedAsset.count, JournalEntry.where(ref_table: "fixed_assets").count, AccountEntry.where(ref_table: "fixed_assets").count ] }

  it "refuses a purchase on a locked day and on a day still to come, and takes an open past day" do
    lock!(today - 1)
    register!(name: "Oven", purchased_on: today - 1, paid_from: cash.id)
    expect(response).to have_http_status(:conflict), response.body
    expect(json.dig(:error, :code)).to eq("day.locked")
    expect(json.dig(:error, :message)).to eq("28 Dec 2026 is locked, and the purchase is booked on that day. Reopen it on Day close first, or choose a day that is open.")

    register!(name: "Fridge", purchased_on: today + 30, paid_from: cash.id)
    expect(response).to have_http_status(:bad_request), response.body
    expect(json.dig(:error, :code)).to eq("fixed_asset.future_date")
    expect(json.dig(:error, :message)).to eq("The purchase date cannot be after today (29 Dec 2026).")
    expect(postings).to eq([ 0, 0, 0 ])

    register!(name: "Oven", purchased_on: today - 2, paid_from: cash.id)
    expect(response).to have_http_status(:created), response.body
    register!(name: "Fridge", purchased_on: today)
    expect(response).to have_http_status(:created), response.body
    register!(name: "Mixer", purchased_on: "") # no date given: today's business day
    expect(response).to have_http_status(:created), response.body
    expect(json[:purchased_on]).to eq(today.to_s)
    expect(postings).to eq([ 3, 3, 1 ])
  end

  it "refuses depreciation booked ahead of today or on a locked day" do
    register!(name: "Oven", purchased_on: Date.new(2026, 6, 10))
    oven = json
    api_post "/api/v1/finance/fixed_assets/#{oven[:id]}/depreciate", { through: (today + 365).to_s }, headers: headers
    expect(response).to have_http_status(:bad_request), response.body
    expect(json.dig(:error, :code)).to eq("fixed_asset.future_date")
    expect(json.dig(:error, :message)).to eq("The depreciation date cannot be after today (29 Dec 2026).")

    lock!(today - 1)
    api_post "/api/v1/finance/fixed_assets/#{oven[:id]}/depreciate", { through: (today - 1).to_s }, headers: headers
    expect(response).to have_http_status(:conflict), response.body
    expect(json.dig(:error, :code)).to eq("day.locked")
    within(biz) { expect(FixedAsset.find(oven[:id]).accumulated_minor).to eq(0) }

    api_post "/api/v1/finance/fixed_assets/#{oven[:id]}/depreciate", {}, headers: headers # through today: 10 Jun to 29 Dec is 6 whole months
    expect(response).to have_http_status(:ok), response.body
    expect(json).to include(accumulated_minor: 600_000, depreciated_through: today.to_s)
  end

  it "books a month only once it has passed since the purchase date, however the runs are spaced" do
    register!(name: "Mixer", purchased_on: Date.new(2026, 1, 15))
    mixer = json
    run = lambda do |through|
      api_post "/api/v1/finance/fixed_assets/#{mixer[:id]}/depreciate", { through: through }, headers: headers
      expect(response).to have_http_status(:ok), response.body
      json[:accumulated_minor]
    end
    expect(run.call("2026-02-14")).to eq(0)        # a day short of the first month
    expect(run.call("2026-02-20")).to eq(100_000)  # one month
    expect(run.call("2026-03-05")).to eq(100_000)  # the second month ends on 15 Mar, not on 1 Mar
    expect(run.call("2026-03-15")).to eq(200_000)
    expect(run.call("2026-12-29")).to eq(1_100_000) # 11 whole months by 29 Dec
    within(biz) { expect(JournalEntry.where(ref_table: "fixed_assets", ref_id: mixer[:id]).where("description LIKE 'Depreciation%'").pluck(:description)).to include("Depreciation Mixer (9 months)") }
  end

  it "counts a month for an asset bought on the 31st when the shorter month ends" do
    register!(name: "Grill", purchased_on: Date.new(2026, 1, 31))
    api_post "/api/v1/finance/fixed_assets/#{json[:id]}/depreciate", { through: "2026-02-28" }, headers: headers
    expect(json[:accumulated_minor]).to eq(100_000)
  end

  it "lets an asset that an earlier run booked a month too early catch up without booking it twice" do
    register!(name: "Fryer", purchased_on: Date.new(2026, 1, 15))
    fryer = json
    # As the old count left it: two months booked by 5 Mar, when only one had passed.
    within(biz) { FixedAsset.find(fryer[:id]).update_columns(accumulated_minor: 200_000, depreciated_through: Date.new(2026, 3, 5)) }
    api_post "/api/v1/finance/fixed_assets/#{fryer[:id]}/depreciate", { through: "2026-03-20" }, headers: headers
    expect(json[:accumulated_minor]).to eq(200_000) # two months have passed and two are booked
    api_post "/api/v1/finance/fixed_assets/#{fryer[:id]}/depreciate", { through: "2026-04-15" }, headers: headers
    expect(json[:accumulated_minor]).to eq(300_000)
  end

  it "refuses a disposal on a locked day or a day still to come" do
    register!(name: "Mixer", purchased_on: Date.new(2026, 1, 15))
    mixer = json
    lock!(today - 1)
    api_post "/api/v1/finance/fixed_assets/#{mixer[:id]}/dispose", { proceeds_minor: 500_000, proceeds_account_id: cash.id, on: (today - 1).to_s }, headers: headers
    expect(response).to have_http_status(:conflict), response.body
    expect(json.dig(:error, :code)).to eq("day.locked")
    api_post "/api/v1/finance/fixed_assets/#{mixer[:id]}/dispose", { proceeds_minor: 500_000, proceeds_account_id: cash.id, on: (today + 1).to_s }, headers: headers
    expect(response).to have_http_status(:bad_request), response.body
    expect(json.dig(:error, :message)).to eq("The disposal date cannot be after today (29 Dec 2026).")
    within(biz) do
      expect(FixedAsset.find(mixer[:id]).status).to eq("active")
      expect(AccountEntry.where(ref_table: "fixed_assets", ref_id: mixer[:id]).count).to eq(0)
    end

    api_post "/api/v1/finance/fixed_assets/#{mixer[:id]}/dispose", { proceeds_minor: 500_000, proceeds_account_id: cash.id }, headers: headers
    expect(response).to have_http_status(:ok), response.body
    expect(json[:status]).to eq("disposed")
  end
end
