require "rails_helper"

# 29 Dec 2026 check: the guards on staff compared permissions only, never branches. A Manager limited to Branch Two sent
# PATCH /staff/<himself> { all_branches: true } and worked at every branch, or placed a cashier at branches he may not
# work at, which undid the branch limit that the order, purchasing and stock guards hold him to. Add Staff also saved a
# branch id that is no branch, and closing a branch left the members limited to it with nowhere to work.
RSpec.describe "Giving branches to staff", type: :request do
  let!(:owner) { signup_business(name: "Three Branches") }
  let(:biz) { owner.business }
  let(:headers) { auth_headers(owner) }
  let(:role) { ->(key) { within(biz) { Role.find_by!(system_key: key) } } }
  let(:main) { within(biz) { Branch.find_by!(is_main: true) } }
  let!(:two) { within(biz) { Branch.create!(name: "Branch Two", code: "B2") } }
  let!(:three) { within(biz) { Branch.create!(name: "Branch Three", code: "B3") } }
  # A Manager who works at Branch Two only, and a cashier of that branch.
  let!(:manager) { within(biz) { Membership.create!(user: create(:user), role: role.("manager"), status: "active", all_branches: false, branch_ids: [ two.id ]) } }
  let!(:cashier) { within(biz) { Membership.create!(user: create(:user), role: role.("cashier"), status: "active", all_branches: false, branch_ids: [ two.id ]) } }
  let(:mh) { auth_headers(manager, branch: two) }

  def branches_of(m) = within(biz) { Membership.find(m.id).then { |x| x.all_branches ? :all : x.branch_ids } }

  describe "a manager limited to one branch" do
    it "cannot give himself every branch, so the branch limit stays his" do
      api_patch "/api/v1/staff/#{manager.id}", { all_branches: true, branch_ids: [] }, headers: mh
      expect(response).to have_http_status(:forbidden), response.body
      expect(json[:error]).to include(code: "staff.branch_not_yours", message: "You work at some branches only, so you cannot give All branches. Choose from your own branches, or ask an owner.")
      expect(branches_of(manager)).to eq([ two.id ])
      get "/api/v1/me", headers: mh.merge("X-Branch-Id" => main.id)
      expect(response).to have_http_status(:forbidden)
      # ... nor one more branch.
      api_patch "/api/v1/staff/#{manager.id}", { all_branches: false, branch_ids: [ two.id, main.id ] }, headers: mh
      expect(response).to have_http_status(:forbidden), response.body
      expect(branches_of(manager)).to eq([ two.id ])
    end

    it "cannot place a member at branches he does not work at, and is told which" do
      api_patch "/api/v1/staff/#{cashier.id}", { all_branches: false, branch_ids: [ main.id, three.id ] }, headers: mh
      expect(response).to have_http_status(:forbidden), response.body
      expect(json[:error]).to include(code: "staff.branch_not_yours", message: "You do not work at Main and Branch Three, so you cannot place staff there. Ask an owner to make this change.")
      api_patch "/api/v1/staff/#{cashier.id}", { all_branches: true }, headers: mh
      expect(response).to have_http_status(:forbidden), response.body
      expect(branches_of(cashier)).to eq([ two.id ])
    end

    it "cannot add staff at every branch or at a branch that is not his, and can at his own" do
      add = ->(extra) { api_post "/api/v1/staff", { name: "New Waiter", email: "new.waiter@example.com", role_id: role.("waiter").id }.merge(extra), headers: mh }
      add.(all_branches: true)
      expect(response).to have_http_status(:forbidden), response.body
      expect(json[:error][:code]).to eq("staff.branch_not_yours")
      add.({}) # no branch named means every branch
      expect(response).to have_http_status(:forbidden), response.body
      add.(all_branches: false, branch_ids: [ two.id, three.id ])
      expect(response).to have_http_status(:forbidden), response.body
      expect(json[:error][:message]).to include("You do not work at Branch Three")
      expect(User.find_by(email: "new.waiter@example.com")).to be_nil
      add.(all_branches: false, branch_ids: [ two.id ])
      expect(response).to have_http_status(:created), response.body
      expect(json).to include(all_branches: false, branch_ids: [ two.id ])
    end

    it "still saves a member who already works elsewhere: the Edit dialog sends the branches with every save" do
      within(biz) { cashier.update!(branch_ids: [ main.id, two.id ]) }
      api_patch "/api/v1/staff/#{cashier.id}", { cashier_role: "supervisor", all_branches: false, branch_ids: [ main.id, two.id ] }, headers: mh
      expect(response).to have_http_status(:ok), response.body
      expect(branches_of(cashier)).to eq([ main.id, two.id ])
      # Taking a branch away is not giving one.
      api_patch "/api/v1/staff/#{cashier.id}", { all_branches: false, branch_ids: [ two.id ] }, headers: mh
      expect(response).to have_http_status(:ok), response.body
      expect(branches_of(cashier)).to eq([ two.id ])
      # A member who worked everywhere is given nothing new by a list.
      within(biz) { cashier.update!(all_branches: true, branch_ids: []) }
      api_patch "/api/v1/staff/#{cashier.id}", { all_branches: true, branch_ids: [] }, headers: mh
      expect(response).to have_http_status(:ok), response.body
      api_patch "/api/v1/staff/#{cashier.id}", { all_branches: false, branch_ids: [ two.id, three.id ] }, headers: mh
      expect(response).to have_http_status(:ok), response.body
      expect(branches_of(cashier)).to eq([ two.id, three.id ])
    end
  end

  describe "those who work at every branch" do
    it "lets an owner, and a manager with all branches, place anyone anywhere" do
      api_patch "/api/v1/staff/#{cashier.id}", { all_branches: false, branch_ids: [ main.id, three.id ] }, headers: headers
      expect(response).to have_http_status(:ok), response.body
      api_patch "/api/v1/staff/#{manager.id}", { all_branches: true, branch_ids: [] }, headers: headers
      expect(response).to have_http_status(:ok), response.body
      everywhere = auth_headers(within(biz) { Membership.find(manager.id) })
      api_patch "/api/v1/staff/#{cashier.id}", { all_branches: true }, headers: everywhere
      expect(response).to have_http_status(:ok), response.body
      api_post "/api/v1/staff", { name: "Anywhere", email: "anywhere@example.com", role_id: role.("waiter").id, all_branches: false, branch_ids: [ three.id ] }, headers: everywhere
      expect(response).to have_http_status(:created), response.body
    end
  end

  describe "a branch id that is no open branch" do
    it "is not saved: alone it leaves no branch, and is refused" do
      expect do
        api_post "/api/v1/staff", { name: "Nowhere", email: "nowhere@example.com", role_id: role.("manager").id, all_branches: false, branch_ids: [ SecureRandom.uuid ] }, headers: headers
      end.not_to(change { within(biz) { Membership.count } })
      expect(response).to have_http_status(:unprocessable_content), response.body
      expect(json[:error][:code]).to eq("staff.no_branch")
      api_post "/api/v1/staff", { name: "Somewhere", email: "somewhere@example.com", role_id: role.("manager").id, all_branches: false, branch_ids: [ SecureRandom.uuid, "not-an-id", two.id ] }, headers: headers
      expect(response).to have_http_status(:created), response.body
      expect(json[:branch_ids]).to eq([ two.id ])
    end

    it "is dropped from an edit too, a closed branch included" do
      within(biz) { three.update!(archived_at: Time.current) }
      api_patch "/api/v1/staff/#{cashier.id}", { all_branches: false, branch_ids: [ three.id, two.id, main.id ] }, headers: headers
      expect(response).to have_http_status(:ok), response.body
      expect(branches_of(cashier)).to eq([ two.id, main.id ])
      api_patch "/api/v1/staff/#{cashier.id}", { all_branches: false, branch_ids: [ three.id ] }, headers: headers
      expect(response).to have_http_status(:unprocessable_content), response.body
      expect(json[:error][:code]).to eq("staff.no_branch")
    end
  end

  describe "closing a branch" do
    it "is refused while active members work only there, and names them" do
      within(biz) do
        manager.update!(branch_ids: [ three.id ])
        cashier.update!(branch_ids: [ three.id, two.id ]) # has another branch: not in the way
      end
      delete "/api/v1/branches/#{three.id}", headers: headers
      expect(response).to have_http_status(:conflict), response.body
      expect(json[:error]).to include(code: "branch.only_branch_of_staff", message: "#{manager.user.name} works only at Branch Three. Give them another branch, or deactivate them, in Staff first.")
      expect(within(biz) { three.reload.archived_at }).to be_nil
      api_patch "/api/v1/staff/#{manager.id}", { all_branches: false, branch_ids: [ three.id, two.id ] }, headers: headers
      expect(response).to have_http_status(:ok), response.body
      delete "/api/v1/branches/#{three.id}", headers: headers
      expect(response).to have_http_status(:no_content), response.body
      # The member the closed branch was one of two for still works at the other.
      get "/api/v1/me", headers: auth_headers(within(biz) { Membership.find(manager.id) }).except("Content-Type")
      expect(response).to have_http_status(:ok), response.body
      expect(json[:branch][:id]).to eq(two.id)
    end

    it "is not held up by a member who left, or by one who works everywhere" do
      within(biz) do
        manager.update!(branch_ids: [ three.id ])
        manager.deactivate!
        cashier.update!(all_branches: true, branch_ids: [ three.id ])
      end
      delete "/api/v1/branches/#{three.id}", headers: headers
      expect(response).to have_http_status(:no_content), response.body
    end
  end
end
