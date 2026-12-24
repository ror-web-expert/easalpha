require "rails_helper"

# ARFAPOS settings pages (24 Dec 2026): loyalty overview cards and tabs, voucher cards, customer feedback and the
# website config sections the spec lists.
RSpec.describe "Settings: loyalty overview, voucher cards, feedback, website sections", type: :request do
  let!(:owner) { signup_business }
  let(:biz) { owner.business }
  let(:headers) { auth_headers(owner) }
  let(:m) { build_menu!(biz) }

  before { within(biz) { PaymentMethod.seed_defaults!(biz) unless PaymentMethod.exists? } }

  it "sums issued and redeemed points, lists customers with points and the history by movement" do
    api_patch "/api/v1/loyalty/settings", { loyalty_enabled: true, loyalty_rupees_per_point: 100, loyalty_point_value_minor: 100, loyalty_min_redeem_points: 10, loyalty_max_redeem_percent: 50 }, headers: headers
    api_post "/api/v1/customers", { name: "Sara", phone: "03001230000" }, headers: headers
    cust = json
    api_post "/api/v1/orders", { order_type: "takeaway", customer_id: cust[:id], lines: [ { product_id: m[:burger].id, quantity: 2 } ], place: true }, headers: headers
    o = json
    api_post "/api/v1/orders/#{o[:id]}/payments", { payments: [ { method_code: "cash", amount_minor: o[:total_minor] } ] }, headers: headers
    earned = within(biz) { Customer.find(cust[:id]).loyalty_points }
    expect(earned).to be > 0
    api_post "/api/v1/customers/#{cust[:id]}/loyalty/adjust", { points: 50, note: "Welcome" }, headers: headers

    get "/api/v1/loyalty/overview", headers: headers
    expect(response).to have_http_status(:ok)
    expect(json[:active_rules]).to eq(2)
    expect(json[:customers_with_points]).to eq(1)
    expect(json[:issued]).to eq(earned)
    expect(json[:redeemed]).to eq(0)
    expect(json[:outstanding]).to eq(earned + 50)

    get "/api/v1/loyalty/customers", params: { q: "Sara" }, headers: headers
    expect(json[:data].size).to eq(1)
    expect(json[:data][0][:points]).to eq(earned + 50)
    expect(json[:data][0][:value_minor]).to eq((earned + 50) * 100)
    expect(json[:data][0][:earned_total]).to eq(earned)

    get "/api/v1/loyalty/history", headers: headers
    expect(json[:data].map { |t| t[:kind] }).to match_array(%w[earn adjust])
    get "/api/v1/loyalty/history", params: { movement: "adjusted" }, headers: headers
    expect(json[:data].map { |t| t[:kind] }).to eq(%w[adjust])
    expect(json[:data][0][:by]).to be_present
  end

  it "counts codes, sent and used vouchers" do
    api_post "/api/v1/customers", { name: "Ali", phone: "03001230001" }, headers: headers
    c = json
    api_post "/api/v1/voucher_batches", { name: "Eid", kind: "personal", value_kind: "fixed", value: 100 }, headers: headers
    b = json
    api_post "/api/v1/voucher_batches/#{b[:id]}/issue", { customer_ids: [ c[:id] ], send: false }, headers: headers
    expect(response).to have_http_status(:ok).or have_http_status(:created)
    get "/api/v1/vouchers/overview", headers: headers
    expect(json).to include(codes: 1, sent: 0, used: 0)
  end

  it "saves the feedback mode, serves it publicly and keeps a scanned form entry under the right tab" do
    get "/api/v1/feedback/settings", headers: headers
    expect(json[:mode]).to eq("off")
    expect(json[:slug]).to eq(biz.slug)
    api_patch "/api/v1/feedback/settings", { mode: "simple", google_review_url: "https://g.page/r/abc/review" }, headers: headers
    expect(json[:mode]).to eq("simple")
    api_patch "/api/v1/feedback/settings", { mode: "nope" }, headers: headers
    expect(response).to have_http_status(:bad_request)

    get "/api/v1/public/feedback/#{biz.slug}"
    expect(response).to have_http_status(:ok)
    expect(json[:mode]).to eq("simple")
    expect(json[:business_name]).to eq(biz.name)

    post "/api/v1/public/feedback/#{biz.slug}", params: { kind: "complaint", message: "Cold fries", name: "Bilal", phone: "0300", table: "4", rating: 2 }, as: :json
    expect(response).to have_http_status(:created)
    post "/api/v1/public/feedback/#{biz.slug}", params: { kind: "compliment", message: "Great chai" }, as: :json
    expect(response).to have_http_status(:created)

    get "/api/v1/feedback", params: { tab: "complaints" }, headers: headers
    expect(json[:data].size).to eq(1)
    expect(json[:data][0]).to include(kind: "complaint", message: "Cold fries", who: "Bilal, 0300, Table 4", rating: 2)
    expect(json[:counts]).to include(all: 2, complaints: 1, compliments: 1, suggestions: 0, resolved: 0)
    get "/api/v1/feedback", params: { tab: "resolved" }, headers: headers
    expect(json[:data]).to eq([])

    api_patch "/api/v1/feedback/settings", { mode: "off" }, headers: headers
    post "/api/v1/public/feedback/#{biz.slug}", params: { kind: "suggestion", message: "More seats" }, as: :json
    expect(response).to have_http_status(:not_found)
  end

  it "serves the website config with the theme section, the groups and the spec fields under the stored row" do
    get "/api/v1/website_config", headers: headers
    expect(json[:section_names]).to include("theme")
    expect(json[:groups][:storefront]).to eq(%w[identity theme pages menu_slider documents footer])
    expect(json[:sections][:theme][:style]).to eq("classic")
    expect(json[:sections][:pages]).to include(:hero_heading, :landing_page, :highlights, :scrolling_band)
    expect(json[:sections][:availability]).to include(:store_status, :web_order_start, :opening_time, :hours_per_day)
    expect(json[:sections][:pricing]).to include(:currency_code, :tax_percent, :delivery_fee_minor)
    api_patch "/api/v1/website_config", { sections: { theme: { style: "modern" }, pages: { hero_heading: "Best karahi in town" } } }, headers: headers
    expect(response).to have_http_status(:ok)
    expect(json[:sections][:theme][:style]).to eq("modern")
    expect(json[:sections][:pages][:hero_heading]).to eq("Best karahi in town")
    expect(json[:sections][:pages][:home]).to eq(true)
  end
end
