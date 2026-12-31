require "rails_helper"

# 31 Dec 2026, the owner's request: a super admin opens any store without asking its owner, sees every store's activity
# with a store filter, and a store's own Audit Logs show that store's activity without the super admin's.
RSpec.describe "Super admin activity", type: :request do
  let!(:owner) { signup_business }
  let!(:other) { signup_business }
  let(:biz) { owner.business }
  let(:admin) { create(:super_admin, name: "Hina from EasAlpha") }
  let(:super_headers) do
    api_post "/api/v1/super/login", { email: admin.email, password: "supersecret1" }
    { "Authorization" => "Bearer #{json[:access_token]}" }
  end
  let(:support) do
    api_post "/api/v1/super/businesses/#{biz.id}/open", {}, headers: super_headers
    expect(response).to have_http_status(:ok), response.body
    { "Authorization" => "Bearer #{json[:access_token]}", "Content-Type" => "application/json" }
  end

  def add_customer(name, headers) = api_post("/api/v1/customers", { name: name, phone: "+92300#{rand(1_000_000..9_999_999)}" }, headers: headers)
  def activity(query = {}) = get("/api/v1/super/activity", params: query, headers: super_headers).then { json[:data] }

  it "opens a store at once, still closed to staff and sign-in changes, and leaves no trace in the store's log" do
    add_customer("Added by support", support)
    expect(response).to have_http_status(:created), response.body
    api_patch "/api/v1/me", { name: "Someone else" }, headers: support
    expect(json[:error][:code]).to eq("support.denied")
    add_customer("Added by the owner", auth_headers(owner))

    get "/api/v1/audit_logs", params: { limit: 100 }, headers: auth_headers(owner)
    expect(json[:data].map { |r| r[:super_admin_id] }.uniq).to eq([ nil ])
    expect(response.body).to include("Added by the owner")
    expect(response.body).not_to include("Added by support")
    get "/api/v1/audit_logs/insights", headers: auth_headers(owner)
    expect(response.body).not_to include("store_open")
    get "/api/v1/exports/audit_logs.csv", headers: auth_headers(owner)
    expect(response.body).not_to include("store_open")
    get "/api/v1/support_sessions", headers: auth_headers(owner)
    expect(json[:data]).to eq([])

    mine = activity(by: "super", business_id: biz.id)
    expect(mine.map { |r| r[:action] }).to include("store_open", "create")
    expect(mine.map { |r| r[:user_name] }.uniq).to eq([ "Hina from EasAlpha" ])
  end

  it "shows every store's activity, or one store's, and nothing older than 30 days" do
    add_customer("Alpha guest", auth_headers(owner))
    add_customer("Beta guest", auth_headers(other))
    AuditLog.create!(business_id: biz.id, action: "void", occurred_at: 31.days.ago)
    all = activity(limit: 100)
    expect(all.map { |r| r[:business][:id] }).to include(biz.id, other.business.id)
    one = activity(limit: 100, business_id: biz.id)
    expect(one.map { |r| r[:business][:id] }.uniq).to eq([ biz.id ])
    expect(one.map { |r| r[:action] }).not_to include("void") # 31 days old
    get "/api/v1/super/activity/options", headers: super_headers
    expect(json[:businesses].map { |b| b[:id] }).to include(biz.id, other.business.id)
  end

  it "says where it was done, and finds the products a store added" do
    within(biz) { AuditLog.record(action: "create", table_name: "products", business: biz, after: { name: "Zinger Burger" }, actor: { user_id: owner.user_id, branch_id: Branch.first.id }) }
    row = activity(business_id: biz.id, table_name: "products", action_name: "create").first
    expect(row).to include(branch_name: within(biz) { Branch.first.name }, device_name: nil, after: { name: "Zinger Burger" })
    get "/api/v1/super/activity/options", headers: super_headers
    expect(json[:sections]).to include(table: "products", label: "Products")
  end

  it "keeps a super admin's own actions out of the store's log and in the super admin log" do
    api_patch "/api/v1/super/businesses/#{biz.id}", { trial_ends_on: "2027-03-01" }, headers: super_headers
    expect(response).to have_http_status(:ok), response.body
    get "/api/v1/audit_logs", params: { q: "trial_ends_on", limit: 100 }, headers: auth_headers(owner)
    expect(json[:data]).to eq([])
    expect(activity(by: "super").map { |r| r[:action] }).to include("settings_change", "login")
  end

  it "is for super admins only, and does not open a deleted store" do
    get "/api/v1/super/activity", headers: auth_headers(owner)
    expect(response).to have_http_status(:unauthorized).or have_http_status(:forbidden)
    api_post "/api/v1/super/businesses/#{biz.id}/open", {}, headers: auth_headers(owner)
    expect(response).to have_http_status(:unauthorized).or have_http_status(:forbidden)
    headers = super_headers
    biz.update!(status: "deleted")
    api_post "/api/v1/super/businesses/#{biz.id}/open", {}, headers: headers
    expect(json[:error][:code]).to eq("business.deleted")
  end
end
