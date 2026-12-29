require "rails_helper"

# 29 Dec 2026 review: on the live server a person who works in two businesses saw one and could not reach the other.
# Membership.all_for_user ran inside the signed-in business and relied on Active Record's unscoped, which does not lift
# the Row-Level Security policy: the other business's membership, role and permissions were hidden, so the session
# listed one business and POST /auth/switch answered 404. The specs run as the database owner, which the policies do
# not bind, so everything here runs as the live server's role.
RSpec.describe "A person in two businesses, as the live database role", type: :request do
  let!(:first) { signup_business(name: "First Grill") }
  let!(:second) { signup_business(name: "Second Cafe") }
  let(:person) { create(:user, email: "two.jobs@example.com", password: "password123") }
  let(:role) { ->(key, b) { within(b) { Role.find_by!(system_key: key) } } }

  def bearer(token) = { "Authorization" => "Bearer #{token}", "Content-Type" => "application/json" }
  def names = json[:businesses].map { |b| b[:name] }

  before do
    within(first.business) { Membership.create!(user: person, role: role.("manager", first.business), status: "active") }
    travel 1.minute
    # Custom access in the second business: its codes live in user_permissions, which the policy hides as well.
    m = within(second.business) { Membership.create!(user: person, role: role.("cashier", second.business), status: "active") }
    within(second.business) { m.set_permissions!(%w[app.admin reports.view_all finance.view]) }
    travel 1.minute
  end

  it "lists both businesses at login, on GET /me and after a refresh, each with the apps it opens" do
    as_app_role do
      expect(EasAlpha::Rls.active?).to be true
      api_post "/api/v1/auth/login", { email: person.email, password: "password123", app: "admin", business_id: first.business_id }
      expect(response).to have_http_status(:ok), response.body
      expect(json[:businesses].map { |b| [ b[:name], b[:role], b[:apps] ] }).to contain_exactly([ "First Grill", "Manager", include("admin", "pos") ], [ "Second Cafe", "Cashier", [ "admin" ] ])
      token, refresh = json.values_at(:access_token, :refresh_token)
      get "/api/v1/me", headers: bearer(token)
      expect(response).to have_http_status(:ok), response.body
      expect(names).to contain_exactly("First Grill", "Second Cafe")
      api_post "/api/v1/auth/refresh", { refresh_token: refresh }
      expect(response).to have_http_status(:ok), response.body
      expect(names).to contain_exactly("First Grill", "Second Cafe")
    end
  end

  it "switches to the other business with that business's own access, and back" do
    as_app_role do
      api_post "/api/v1/auth/login", { email: person.email, password: "password123", app: "admin", business_id: first.business_id }
      token = json[:access_token]
      travel 1.minute
      api_post "/api/v1/auth/switch", { business_id: second.business_id }, headers: bearer(token)
      expect(response).to have_http_status(:ok), response.body
      expect(json[:business][:id]).to eq(second.business_id)
      expect(json[:permissions]).to contain_exactly("app.admin", "reports.view_all", "finance.view")
      expect(names).to contain_exactly("First Grill", "Second Cafe")
      there = json[:access_token]
      # The new session works in the second business and sees only it: the connection was handed back to it.
      get "/api/v1/branches", headers: bearer(there)
      expect(response).to have_http_status(:ok), response.body
      expect(json[:data].map { |b| b[:business_id] }.uniq).to eq([ second.business_id ])
      travel 1.minute
      api_post "/api/v1/auth/switch", { business_id: first.business_id }, headers: bearer(there)
      expect(response).to have_http_status(:ok), response.body
      expect(json[:business][:id]).to eq(first.business_id)
      expect(json[:permissions]).to include("staff.manage")
    end
  end

  it "still answers 404 for a business the person does not belong to, and hands the connection back to the business" do
    stranger = signup_business(name: "Third Place")
    as_app_role do
      api_post "/api/v1/auth/login", { email: person.email, password: "password123", app: "admin", business_id: first.business_id }
      token = json[:access_token]
      api_post "/api/v1/auth/switch", { business_id: stranger.business_id }, headers: bearer(token)
      expect(response).to have_http_status(:not_found)
      expect(json[:error][:code]).to eq("business.not_member")
      Tenancy::Context.with(first.business) do
        expect(Membership.all_for_user(person.id).map(&:business_id)).to contain_exactly(first.business_id, second.business_id)
        # After the lookup the policy binds again: only this business's members are visible.
        expect(Membership.unscoped.pluck(:business_id).uniq).to eq([ first.business_id ])
      end
    end
  end
end
