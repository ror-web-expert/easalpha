require "rails_helper"

# 29 Dec 2026 review: staff.manage (the default Manager) was enough to become Owner. PATCH /staff/:id took any role, the
# Owner role included; POST /roles copied the Owner role; POST /staff/:id/set_pin set the owner's PIN, which then signed
# in as the owner on a till; and PATCH /staff/<owner> could take the owner's branches away, which locked the owner out.
# Only PUT /staff/:id/permissions compared what was given with what the giver holds.
RSpec.describe "Staff and roles: nobody reaches above their own access", type: :request do
  let!(:owner) { signup_business }
  let(:biz) { owner.business }
  let(:headers) { auth_headers(owner) }
  let(:role) { ->(key) { within(biz) { Role.find_by!(system_key: key) } } }
  let!(:manager) { add_member!(biz, "manager", pin: "1111") }
  let!(:cashier) { add_member!(biz, "cashier", pin: "2222") }
  let(:mh) { auth_headers(manager) }
  # A copy of the Owner role, which only an owner can make: everything the owner holds, without the name.
  let(:boss_role) do
    api_post "/api/v1/roles", { name: "Boss", copy_from_role_id: role.("owner").id }, headers: headers
    expect(response).to have_http_status(:created), response.body
    within(biz) { Role.find(json[:id]) }
  end
  let(:boss) { within(biz) { Membership.create!(user: create(:user), role: boss_role, status: "active") } }

  def role_of(m) = within(biz) { Membership.find(m.id).role.system_key || Membership.find(m.id).role.name }

  it "starts from a Manager who manages staff and lacks settings, billing and payroll" do
    expect(manager.can?("staff.manage")).to be true
    expect(%w[settings.manage billing.manage payroll.manage].map { |c| manager.can?(c) }).to eq([ false, false, false ])
  end

  describe "giving a role" do
    it "refuses a manager who gives himself, or anyone, the Owner role" do
      api_patch "/api/v1/staff/#{manager.id}", { role_id: role.("owner").id }, headers: mh
      expect(response).to have_http_status(:forbidden), response.body
      expect(json[:error][:code]).to eq("staff.owner_role")
      expect(role_of(manager)).to eq("manager")
      api_patch "/api/v1/staff/#{cashier.id}", { role_id: role.("owner").id }, headers: mh
      expect(response).to have_http_status(:forbidden)
      expect(role_of(cashier)).to eq("cashier")
    end

    it "refuses a manager who copies the Owner role" do
      expect do
        api_post "/api/v1/roles", { name: "Boss copy", copy_from_role_id: role.("owner").id }, headers: mh
      end.not_to(change { within(biz) { Role.count } })
      expect(response).to have_http_status(:forbidden), response.body
      expect(json[:error][:code]).to eq("permission.escalation")
    end

    it "refuses a manager who gives a role that holds more than he does, to himself or to a new member" do
      api_patch "/api/v1/staff/#{manager.id}", { role_id: boss_role.id }, headers: mh
      expect(response).to have_http_status(:forbidden), response.body
      expect(json[:error][:code]).to eq("permission.escalation")
      expect(role_of(manager)).to eq("manager")
      api_post "/api/v1/staff", { name: "Friend", email: "friend@example.com", password: "password123", role_id: boss_role.id }, headers: mh
      expect(response).to have_http_status(:forbidden), response.body
      expect(json[:error][:code]).to eq("permission.escalation")
      expect(User.find_by(email: "friend@example.com")).to be_nil
    end

    it "refuses a manager who narrows a role that holds more than he does" do
      api_put "/api/v1/roles/#{boss_role.id}", { permissions: [ { code: "orders.create" } ] }, headers: mh
      expect(response).to have_http_status(:forbidden), response.body
      expect(json[:error][:code]).to eq("permission.escalation")
      expect(within(biz) { boss_role.reload.permission_codes }).to include("settings.manage", "billing.manage")
    end

    it "still lets a manager do a manager's work: copy and give the roles he covers, and add staff on them" do
      api_post "/api/v1/roles", { name: "Senior cashier", copy_from_role_id: role.("cashier").id }, headers: mh
      expect(response).to have_http_status(:created), response.body
      api_patch "/api/v1/staff/#{cashier.id}", { role_id: json[:id] }, headers: mh
      expect(response).to have_http_status(:ok), response.body
      api_patch "/api/v1/staff/#{cashier.id}", { role_id: role.("manager").id }, headers: mh
      expect(response).to have_http_status(:ok), response.body
      api_post "/api/v1/staff", { name: "New Waiter", email: "waiter@example.com", role_id: role.("waiter").id, pin: "3333" }, headers: mh
      expect(response).to have_http_status(:created), response.body
      api_put "/api/v1/roles/#{role.('cashier').id}", { permissions: [ { code: "orders.create" }, { code: "app.pos" } ] }, headers: mh
      expect(response).to have_http_status(:ok), response.body
    end

    it "lets the Edit dialog save a member whose role stays the same, whatever that role holds" do
      # The dialog sends role_id with every save. A member the owner narrowed by hand (custom access) on a big role is
      # within the manager's reach; saving their branches must not be read as giving the big role.
      narrowed = boss
      api_put "/api/v1/staff/#{narrowed.id}/permissions", { preset: "cashier" }, headers: headers
      expect(response).to have_http_status(:ok), response.body
      api_patch "/api/v1/staff/#{narrowed.id}", { role_id: boss_role.id, all_branches: true, branch_ids: [] }, headers: mh
      expect(response).to have_http_status(:ok), response.body
      # ... but handing them the big role's access back is giving it.
      api_put "/api/v1/staff/#{narrowed.id}/permissions", { reset: true }, headers: mh
      expect(response).to have_http_status(:forbidden), response.body
      expect(json[:error][:code]).to eq("permission.escalation")
      expect(within(biz) { Membership.find(narrowed.id).permissions_mode }).to eq("custom")
    end

    it "keeps the owner's own way of making a second owner" do
      api_patch "/api/v1/staff/#{manager.id}", { role_id: role.("owner").id }, headers: headers
      expect(response).to have_http_status(:ok), response.body
      expect(role_of(manager)).to eq("owner")
    end
  end

  describe "changing a member who holds more than you" do
    let(:till) { within(biz) { Device.create!(branch: Branch.first, name: "Till", kind: "till", paired_at: Time.current) } }

    it "refuses a manager who sets the owner's PIN, so that PIN never signs in as the owner" do
      api_post "/api/v1/staff/#{owner.id}/set_pin", { pin: "4321" }, headers: mh
      expect(response).to have_http_status(:forbidden), response.body
      expect(json[:error][:code]).to eq("staff.higher_access")
      api_post "/api/v1/devices/pin_login", { pin: "4321" }, headers: device_headers(till)
      expect(response).to have_http_status(:unauthorized)
      expect(json[:error][:code]).to eq("pin.invalid")
    end

    it "refuses a manager who takes the owner's branches away, changes the owner's role or deactivates an owner" do
      api_patch "/api/v1/staff/#{owner.id}", { all_branches: false, branch_ids: [] }, headers: mh
      expect(response).to have_http_status(:forbidden), response.body
      expect(json[:error][:code]).to eq("staff.higher_access")
      expect(within(biz) { Membership.find(owner.id).all_branches }).to be true
      get "/api/v1/me", headers: headers
      expect(response).to have_http_status(:ok)
      # Two owners: the last-owner rule no longer covers either of them.
      second = within(biz) { Membership.create!(user: create(:user), role: role.("owner"), status: "active") }
      api_patch "/api/v1/staff/#{second.id}", { role_id: role.("cashier").id }, headers: mh
      expect(response).to have_http_status(:forbidden)
      api_post "/api/v1/staff/#{second.id}/deactivate", {}, headers: mh
      expect(response).to have_http_status(:forbidden)
      expect(json[:error][:code]).to eq("staff.higher_access")
      expect(within(biz) { Membership.find(second.id) }).to have_attributes(status: "active", role_id: role.("owner").id)
    end

    it "refuses a manager who changes, re-keys, deactivates or brings back a member with access he lacks" do
      api_post "/api/v1/staff/#{boss.id}/set_pin", { pin: "4321" }, headers: mh
      expect(response).to have_http_status(:forbidden), response.body
      expect(json[:error][:code]).to eq("staff.higher_access")
      expect(json[:error][:message]).to include("Ask an owner")
      api_patch "/api/v1/staff/#{boss.id}", { role_id: role.("cashier").id }, headers: mh
      expect(response).to have_http_status(:forbidden)
      api_put "/api/v1/staff/#{boss.id}/permissions", { codes: %w[orders.create] }, headers: mh
      expect(response).to have_http_status(:forbidden)
      api_post "/api/v1/staff/#{boss.id}/deactivate", {}, headers: mh
      expect(response).to have_http_status(:forbidden)
      expect(within(biz) { Membership.find(boss.id) }).to have_attributes(status: "active", role_id: boss_role.id, permissions_mode: "role", pin_digest: nil)
      within(biz) { boss.deactivate! }
      api_post "/api/v1/staff/#{boss.id}/reactivate", {}, headers: mh
      expect(response).to have_http_status(:forbidden)
      expect(within(biz) { Membership.find(boss.id).status }).to eq("deactivated")
    end

    it "still lets a manager set his own PIN and manage the members he covers" do
      api_post "/api/v1/staff/#{manager.id}/set_pin", { pin: "7777" }, headers: mh
      expect(response).to have_http_status(:ok), response.body
      api_post "/api/v1/staff/#{cashier.id}/set_pin", { pin: "8888" }, headers: mh
      expect(response).to have_http_status(:ok), response.body
      peer = add_member!(biz, "manager")
      api_patch "/api/v1/staff/#{peer.id}", { role_id: role.("manager").id, all_branches: true, branch_ids: [] }, headers: mh
      expect(response).to have_http_status(:ok), response.body
      api_post "/api/v1/staff/#{cashier.id}/deactivate", {}, headers: mh
      expect(response).to have_http_status(:ok), response.body
      api_post "/api/v1/staff/#{cashier.id}/reactivate", {}, headers: mh
      expect(response).to have_http_status(:ok), response.body
    end

    it "does not count a restriction as access: a member who must type a PIN to update orders is still the manager's to manage" do
      api_put "/api/v1/staff/#{cashier.id}/permissions", { codes: PermissionPreset.codes_for("cashier") + %w[REQUIRE_PIN_FOR_ORDER_UPDATE] }, headers: mh
      expect(response).to have_http_status(:ok), response.body
      expect(within(biz) { Membership.find(cashier.id).permission_codes }).to include("REQUIRE_PIN_FOR_ORDER_UPDATE")
      api_post "/api/v1/staff/#{cashier.id}/set_pin", { pin: "8888" }, headers: mh
      expect(response).to have_http_status(:ok), response.body
    end

    it "leaves the owner free to change anyone" do
      api_post "/api/v1/staff/#{boss.id}/set_pin", { pin: "4321" }, headers: headers
      expect(response).to have_http_status(:ok), response.body
      api_patch "/api/v1/staff/#{boss.id}", { role_id: role.("cashier").id }, headers: headers
      expect(response).to have_http_status(:ok), response.body
    end
  end
end
