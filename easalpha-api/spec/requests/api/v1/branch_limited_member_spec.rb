require "rails_helper"

# 29 Dec 2026 review: a member limited to a branch other than the main one could not use the admin panel at all. Every
# sign-in issued the main branch, whatever the membership's branches, and every request then answered 403 "You cannot
# work at this branch", the branch picker's own call included. And Add Staff accepted "All branches" off with no branch
# ticked: a member who could work nowhere.
RSpec.describe "A member limited to some branches", type: :request do
  let!(:owner) { signup_business(name: "Two Branches") }
  let(:biz) { owner.business }
  let(:headers) { auth_headers(owner) }
  let(:main) { within(biz) { Branch.find_by!(is_main: true) } }
  let!(:two) { within(biz) { Branch.create!(name: "Branch Two", code: "B2") } }
  let(:role) { ->(key) { within(biz) { Role.find_by!(system_key: key) } } }

  def bearer(token, branch: nil) = { "Authorization" => "Bearer #{token}", "Accept" => "application/json", "X-Branch-Id" => branch }.compact

  def add_manager!(branch_ids, email: "branch.manager@example.com")
    api_post "/api/v1/staff", { name: "Branch Manager", email: email, password: "password123", role_id: role.("manager").id, all_branches: false, branch_ids: branch_ids, staff_type: "admin" }, headers: headers
    expect(response).to have_http_status(:created), response.body
    within(biz) { Membership.find(json[:id]) }
  end

  def login(email = "branch.manager@example.com")
    api_post "/api/v1/auth/login", { email: email, password: "password123", app: "admin" }
    expect(response).to have_http_status(:ok), response.body
    json
  end

  describe "signing in to the admin" do
    it "starts at a branch the member may work at, and stays there after a refresh" do
      add_manager!([ two.id ])
      session = login
      expect(session[:branch]).to include(id: two.id, name: "Branch Two")
      # The web keeps session.branch.id and sends it as X-Branch-Id on every call.
      web = bearer(session[:access_token], branch: session[:branch][:id])
      get "/api/v1/me", headers: web
      expect(response).to have_http_status(:ok), response.body
      expect(json[:branch][:id]).to eq(two.id)
      get "/api/v1/orders", headers: web
      expect(response).to have_http_status(:ok), response.body
      api_post "/api/v1/auth/refresh", { refresh_token: session[:refresh_token] }
      expect(response).to have_http_status(:ok), response.body
      expect(json[:branch][:id]).to eq(two.id)
    end

    it "still starts at the main branch for a member who may work there, and for one with every branch" do
      add_manager!([ main.id, two.id ])
      expect(login[:branch][:id]).to eq(main.id)
      api_post "/api/v1/auth/login", { email: owner.user.email, password: "password123", app: "admin" }
      expect(json[:branch][:id]).to eq(main.id)
    end

    it "moves a session issued for a branch that is not the member's to one that is, when the request names no branch" do
      manager = add_manager!([ two.id ])
      # A session from before the fix, or from before the owner changed the member's branches: its token names Main.
      old = auth_headers(manager, branch: main).except("Content-Type")
      get "/api/v1/me", headers: old
      expect(response).to have_http_status(:ok), response.body
      expect(json[:branch][:id]).to eq(two.id)
    end

    it "refuses a branch the request names that is not the member's, as before" do
      manager = add_manager!([ two.id ])
      get "/api/v1/me", headers: auth_headers(manager, branch: two).merge("X-Branch-Id" => main.id)
      expect(response).to have_http_status(:forbidden)
      expect(json[:error]).to include(code: "branch.not_allowed", message: "You cannot work at this branch")
    end

    # 29 Dec 2026 check: the admin lets go of the branch picked in the top bar when it is refused. An order of another
    # branch is refused with the same code while the picked branch is fine, and that moved the member to another
    # branch, where their next save landed. The refusal of the request's own branch names it; a record's names none.
    it "names the branch it refuses, which the refusal of another branch's order does not" do
      manager = add_manager!([ main.id, two.id ])
      three = within(biz) { Branch.create!(name: "Branch Three", code: "B3") }
      get "/api/v1/me", headers: auth_headers(manager, branch: two).merge("X-Branch-Id" => three.id)
      expect(response).to have_http_status(:forbidden)
      expect(json[:error]).to include(code: "branch.not_allowed", details: { branch_id: three.id })
      # A branch closed since it was picked: the answer names what the request sent, so the admin lets go of it.
      within(biz) { main.update!(is_main: false); two.update!(is_main: true) }
      limited = add_manager!([ main.id ], email: "main.only@example.com")
      closed = SecureRandom.uuid
      get "/api/v1/me", headers: auth_headers(limited, branch: main).merge("X-Branch-Id" => closed)
      expect(response).to have_http_status(:forbidden)
      expect(json[:error]).to include(code: "branch.not_allowed", details: { branch_id: closed })

      menu = build_menu!(biz, with_tax: false)
      api_post "/api/v1/orders", { order_type: "takeaway", lines: [ { product_id: menu[:burger].id, quantity: 1 } ] }, headers: headers.merge("X-Branch-Id" => three.id)
      expect(response).to have_http_status(:created), response.body
      get "/api/v1/orders/#{json[:id]}", headers: auth_headers(manager, branch: two).merge("X-Branch-Id" => two.id)
      expect(response).to have_http_status(:forbidden)
      expect(json[:error]).to include(code: "branch.not_allowed", message: "This order belongs to a branch you do not work at")
      expect(json[:error]).not_to have_key(:details)
    end

    it "never moves a till's session to another branch: a till sells where it stands" do
      cashier = within(biz) { Membership.create!(user: create(:user), role: role.("cashier"), status: "active", all_branches: false, branch_ids: [ two.id ]) }
      till = within(biz) { Device.create!(branch: main, name: "Main till", kind: "till", paired_at: Time.current) }
      get "/api/v1/me", headers: auth_headers(cashier, app: "pos", device: till, branch: main)
      expect(response).to have_http_status(:forbidden)
      expect(json[:error][:code]).to eq("branch.not_allowed")
    end
  end

  describe "GET /branches, which the branch picker reads" do
    it "lists every branch and says which ones the member may work at" do
      manager = add_manager!([ two.id ])
      get "/api/v1/branches", headers: auth_headers(manager, branch: two)
      expect(response).to have_http_status(:ok), response.body
      expect(json[:data].map { |b| [ b[:name], b[:allowed] ] }).to contain_exactly([ "Main", false ], [ "Branch Two", true ])
      get "/api/v1/branches", headers: headers
      expect(json[:data].map { |b| b[:allowed] }).to eq([ true, true ])
    end
  end

  describe "a member with no branch at all" do
    it "is refused by Add Staff, with words that say what to do" do
      expect do
        api_post "/api/v1/staff", { name: "No Branch", email: "nowhere@example.com", password: "password123", role_id: role.("cashier").id, all_branches: false, branch_ids: [], pin: "4455", staff_type: "cashier" }, headers: headers
      end.not_to(change { within(biz) { Membership.count } })
      expect(response).to have_http_status(:unprocessable_content), response.body
      expect(json[:error]).to include(code: "staff.no_branch", message: "Tick at least one branch, or All branches.")
      expect(User.find_by(email: "nowhere@example.com")).to be_nil
    end

    it "is refused by Edit Staff too, while other edits of a member already in that state still save" do
      manager = add_manager!([ two.id ])
      api_patch "/api/v1/staff/#{manager.id}", { all_branches: false, branch_ids: [] }, headers: headers
      expect(response).to have_http_status(:unprocessable_content), response.body
      expect(json[:error][:code]).to eq("staff.no_branch")
      expect(within(biz) { Membership.find(manager.id).branch_ids }).to eq([ two.id ])
      within(biz) { manager.update_columns(branch_ids: []) } # as Add Staff could leave a member before the fix
      api_patch "/api/v1/staff/#{manager.id}", { staff_type: "admin" }, headers: headers
      expect(response).to have_http_status(:ok), response.body
      api_patch "/api/v1/staff/#{manager.id}", { all_branches: true, branch_ids: [] }, headers: headers
      expect(response).to have_http_status(:ok), response.body
    end

    it "keeps the default of every branch when Add Staff names none" do
      api_post "/api/v1/staff", { name: "Everywhere", email: "everywhere@example.com", role_id: role.("cashier").id, pin: "4456" }, headers: headers
      expect(response).to have_http_status(:created), response.body
      expect(json).to include(all_branches: true, branch_ids: [])
    end
  end
end
