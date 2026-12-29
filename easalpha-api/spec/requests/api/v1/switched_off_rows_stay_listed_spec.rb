require "rails_helper"

# 29 Dec 2026 review, screens-ops-6: switching "Active" off on a delivery zone, a regular-discount tier or a loyalty
# redemption option removed it from its admin screen for good. The list returned active rows only and the update found
# active rows only, so the row could never be switched on again and had to be typed in once more. Switched off is not
# archived: the admin lists and finds by archived_at, and the till and the quotes keep reading active rows only.
RSpec.describe "Admin lists: a row switched off stays listed and can be switched on again", type: :request do
  let!(:owner) { signup_business }
  let(:biz) { owner.business }
  let(:headers) { auth_headers(owner) }
  let(:branch) { within(biz) { Branch.first } }

  def listed(path)
    get path, headers: headers
    expect(response).to have_http_status(:ok), response.body
    json[:data].map { |r| [ r[:name], r[:active] ] }
  end

  it "delivery zone: off, still listed as inactive, not quoted, on again, then archived for good" do
    api_post "/api/v1/delivery_zones", { name: "DHA", areas: [ "DHA", "Phase 5" ], charge_minor: 15_000, min_order_minor: 100_000, eta_minutes: 30, active: true }, headers: headers
    expect(response).to have_http_status(:created), response.body
    id = json[:id]
    api_patch "/api/v1/delivery_zones/#{id}", { active: false }, headers: headers
    expect(response).to have_http_status(:ok), response.body
    expect(listed("/api/v1/delivery_zones")).to eq([ [ "DHA", false ] ])
    # A zone that is off charges nobody: the quote the till and the admin read does not match it.
    get "/api/v1/delivery_zones/quote", params: { text: "House 12, Phase 5, DHA" }, headers: headers
    expect(json[:zone]).to be_nil

    api_patch "/api/v1/delivery_zones/#{id}", { active: true }, headers: headers
    expect(response).to have_http_status(:ok), response.body
    expect(listed("/api/v1/delivery_zones")).to eq([ [ "DHA", true ] ])
    get "/api/v1/delivery_zones/quote", params: { text: "House 12, Phase 5, DHA" }, headers: headers
    expect(json[:zone][:name]).to eq("DHA")

    # Off, then archived from the list: gone for good, and no longer found.
    api_patch "/api/v1/delivery_zones/#{id}", { active: false }, headers: headers
    delete "/api/v1/delivery_zones/#{id}", headers: headers
    expect(response).to have_http_status(:no_content)
    expect(listed("/api/v1/delivery_zones")).to eq([])
    api_patch "/api/v1/delivery_zones/#{id}", { active: true }, headers: headers
    expect(response).to have_http_status(:not_found)
  end

  it "regular discount tier: off, still listed as inactive, not given at the till, on again, then removed" do
    api_post "/api/v1/regular_discount_tiers", { name: "Weekly regular", within_days: 7, kind: "percent", value: 10, min_order_minor: 0, active: true }, headers: headers
    expect(response).to have_http_status(:created), response.body
    id = json[:id]
    api_patch "/api/v1/regular_discount_tiers/#{id}", { active: false }, headers: headers
    expect(response).to have_http_status(:ok), response.body
    expect(listed("/api/v1/regular_discount_tiers")).to eq([ [ "Weekly regular", false ] ])
    # The till's catalogue and the tier the server applies still read active tiers only.
    get "/api/v1/catalog", headers: headers
    expect(json[:regular_discount_tiers]).to eq([])
    expect(within(biz) { RegularDiscountTier.active.count }).to eq(0)

    api_patch "/api/v1/regular_discount_tiers/#{id}", { active: true }, headers: headers
    expect(response).to have_http_status(:ok), response.body
    expect(listed("/api/v1/regular_discount_tiers")).to eq([ [ "Weekly regular", true ] ])

    api_patch "/api/v1/regular_discount_tiers/#{id}", { active: false }, headers: headers
    delete "/api/v1/regular_discount_tiers/#{id}", headers: headers
    expect(response).to have_http_status(:no_content)
    expect(listed("/api/v1/regular_discount_tiers")).to eq([])
    api_patch "/api/v1/regular_discount_tiers/#{id}", { active: true }, headers: headers
    expect(response).to have_http_status(:not_found)
  end

  it "loyalty redemption option: off, still listed as inactive, not redeemable, on again, then removed" do
    api_post "/api/v1/loyalty/redemption_options", { name: "Rs 100 off", points: 100, kind: "fixed", value: 100, active: true }, headers: headers
    expect(response).to have_http_status(:created), response.body
    id = json[:id]
    api_post "/api/v1/loyalty/redemption_options", { name: "Rs 50 off", points: 50, kind: "fixed", value: 50, active: true }, headers: headers
    api_patch "/api/v1/loyalty/redemption_options/#{id}", { active: false }, headers: headers
    expect(response).to have_http_status(:ok), response.body
    expect(listed("/api/v1/loyalty/redemption_options")).to eq([ [ "Rs 50 off", true ], [ "Rs 100 off", false ] ])
    expect(within(biz) { LoyaltyRedemptionOption.active.pluck(:name) }).to eq([ "Rs 50 off" ])

    api_patch "/api/v1/loyalty/redemption_options/#{id}", { active: true }, headers: headers
    expect(response).to have_http_status(:ok), response.body
    expect(listed("/api/v1/loyalty/redemption_options")).to eq([ [ "Rs 50 off", true ], [ "Rs 100 off", true ] ])

    api_patch "/api/v1/loyalty/redemption_options/#{id}", { active: false }, headers: headers
    delete "/api/v1/loyalty/redemption_options/#{id}", headers: headers
    expect(response).to have_http_status(:no_content)
    expect(listed("/api/v1/loyalty/redemption_options")).to eq([ [ "Rs 50 off", true ] ])
    api_patch "/api/v1/loyalty/redemption_options/#{id}", { active: true }, headers: headers
    expect(response).to have_http_status(:not_found)
  end
end
