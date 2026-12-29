require "rails_helper"

# 29 Dec 2026 check, beside the guards of staff_escalation_spec.rb: a Manager could still sign the owner out of every
# device (POST /staff/:id/revoke_sessions), end one of the owner's sessions, and archive a role that holds more than he
# does while nobody was on it, although changing that role was refused him.
RSpec.describe "Staff and roles: what a manager cannot do to those above him", type: :request do
  let!(:owner) { signup_business }
  let(:biz) { owner.business }
  let(:headers) { auth_headers(owner) }
  let(:role) { ->(key) { within(biz) { Role.find_by!(system_key: key) } } }
  let!(:manager) { add_member!(biz, "manager") }
  let!(:cashier) { add_member!(biz, "cashier") }
  let(:mh) { auth_headers(manager) }

  def live_sessions(m) = within(biz) { RefreshToken.where(membership_id: m.id).valid.count }
  def sign_in!(m) = within(biz) { Auth::SessionIssuer.issue(user: m.user, membership: m, app: "admin", branch: Branch.first, request: nil) }

  describe "signing a member out" do
    before { [ owner, manager, cashier ].each { |m| sign_in!(m) } }

    it "refuses a manager who signs the owner out of every device" do
      expect(live_sessions(owner)).to eq(1)
      api_post "/api/v1/staff/#{owner.id}/revoke_sessions", {}, headers: mh
      expect(response).to have_http_status(:forbidden), response.body
      expect(json[:error]).to include(code: "staff.higher_access", message: "Only an owner can change an owner. Ask an owner to make this change.")
      expect(live_sessions(owner)).to eq(1)
    end

    it "refuses a manager who ends one session of the owner" do
      token = within(biz) { RefreshToken.where(membership_id: owner.id).valid.first }
      api_post "/api/v1/staff/sessions/#{token.id}/revoke", {}, headers: mh
      expect(response).to have_http_status(:forbidden), response.body
      expect(json[:error][:code]).to eq("staff.higher_access")
      expect(live_sessions(owner)).to eq(1)
    end

    it "still lets a manager sign out a member he covers, and himself, and the owner sign out anyone" do
      api_post "/api/v1/staff/#{cashier.id}/revoke_sessions", {}, headers: mh
      expect(response).to have_http_status(:ok), response.body
      expect(json[:revoked]).to eq(1)
      token = within(biz) { RefreshToken.where(membership_id: manager.id).valid.first }
      api_post "/api/v1/staff/sessions/#{token.id}/revoke", {}, headers: mh
      expect(response).to have_http_status(:ok), response.body
      sign_in!(manager)
      api_post "/api/v1/staff/#{manager.id}/revoke_sessions", {}, headers: headers
      expect(response).to have_http_status(:ok), response.body
      expect(live_sessions(manager)).to eq(0)
    end
  end

  describe "archiving a role" do
    it "refuses a manager who archives a role that holds more than he does, and lets the owner" do
      api_post "/api/v1/roles", { name: "Boss", copy_from_role_id: role.("owner").id }, headers: headers
      boss = json[:id]
      delete "/api/v1/roles/#{boss}", headers: mh
      expect(response).to have_http_status(:forbidden), response.body
      expect(json[:error][:code]).to eq("permission.escalation")
      expect(within(biz) { Role.find(boss).archived_at }).to be_nil
      delete "/api/v1/roles/#{boss}", headers: headers
      expect(response).to have_http_status(:no_content), response.body
    end

    it "still lets a manager archive a role he covers" do
      api_post "/api/v1/roles", { name: "Senior cashier", copy_from_role_id: role.("cashier").id }, headers: mh
      expect(response).to have_http_status(:created), response.body
      delete "/api/v1/roles/#{json[:id]}", headers: mh
      expect(response).to have_http_status(:no_content), response.body
    end
  end
end
