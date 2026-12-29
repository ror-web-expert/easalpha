require "rails_helper"

# 29 Dec 2026 review: the branch comparison listed every branch of the business to a member limited to one branch,
# with the other branch's orders, revenue, expenses, cost of goods, gross profit and khata, although the API refuses
# that member the other branch's own reports (403 branch.not_allowed). The stock Manager and Accountant roles hold
# the permission the comparison asks for.
RSpec.describe "Branch comparison for a member limited to some branches", type: :request do
  let!(:owner) { signup_business }
  let(:biz) { owner.business }
  let(:main) { within(biz) { Branch.find_by!(is_main: true) } }
  let!(:m) { build_menu!(biz) }
  let(:day) { today_for(biz) }
  let(:headers) { auth_headers(owner) }

  before { within(biz) { PaymentMethod.seed_defaults!(biz) unless PaymentMethod.exists? } }

  def branch!(name, code)
    api_post "/api/v1/branches", { name: name, code: code }, headers: headers
    expect(response).to have_http_status(:created), response.body
    json[:id]
  end

  def manager!(branch_ids)
    role_id = within(biz) { Role.find_by!(system_key: "manager").id }
    api_post "/api/v1/staff", { name: "Branch Manager", email: "mgr-#{SecureRandom.hex(3)}@example.com", password: "password123", role_id: role_id, all_branches: false, branch_ids: branch_ids }, headers: headers
    expect(response).to have_http_status(:created), response.body
    expect(json).to include(all_branches: false, branch_ids: branch_ids)
    within(biz) { Membership.find(json[:id]) }
  end

  # One paid order at the branch the headers name; returns its total.
  def sale!(product, at: nil)
    hs = at ? headers.merge("X-Branch-Id" => at) : headers
    api_post "/api/v1/orders", { order_type: "walk_in", lines: [ { product_id: product.id } ], place: true }, headers: hs
    expect(response).to have_http_status(:created), response.body
    total = json[:total_minor]
    api_post "/api/v1/orders/#{json[:id]}/payments", { payments: [ { method_code: "cash", amount_minor: total } ] }, headers: hs
    expect(response).to have_http_status(:created), response.body
    total
  end

  def compare(as)
    get "/api/v1/reports/branches?from=#{day}&to=#{day}", headers: auth_headers(as)
    expect(response).to have_http_status(:ok), response.body
    json
  end

  it "shows a member limited to one branch that branch alone, and totals of what is shown" do
    north = branch!("North", "NTH")
    at_main = sale!(m[:burger])
    at_north = sale!(m[:chai], at: north)
    manager = manager!([ main.id ])
    expect(within(biz) { manager.can?("finance.view") || manager.can?("reports.view_all") }).to be(true)

    # The API already refuses this member North's own reports.
    get "/api/v1/reports/overview?from=#{day}&to=#{day}", headers: auth_headers(manager).merge("X-Branch-Id" => north)
    expect(response).to have_http_status(:forbidden)
    expect(json[:error][:code]).to eq("branch.not_allowed")

    seen = compare(manager)
    expect(seen[:rows].map { |r| r[:branch][:name] }).to eq([ main.name ])
    expect(seen[:rows].first).to include(orders: 1, revenue_minor: at_main, share_percent: 100.0)
    expect(seen).to include(total_revenue_minor: at_main, total_orders: 1)
    expect(response.body).not_to include("North")

    # The owner, and anyone who works at every branch, still sees them all.
    all = compare(owner)
    expect(all[:rows].map { |r| [ r[:branch][:name], r[:revenue_minor] ] }).to eq([ [ main.name, at_main ], [ "North", at_north ] ])
    expect(all).to include(total_revenue_minor: at_main + at_north, total_orders: 2)
  end

  it "shows a member of two branches out of three those two" do
    north = branch!("North", "NTH")
    south = branch!("South", "STH")
    sale!(m[:burger])
    at_north = sale!(m[:chai], at: north)
    at_south = sale!(m[:burger], at: south)
    seen = compare(manager!([ north, south ]))
    expect(seen[:rows].map { |r| r[:branch][:name] }).to eq(%w[North South])
    expect(seen[:total_revenue_minor]).to eq(at_north + at_south)
    expect(seen[:rows].sum { |r| r[:share_percent] }).to be_within(0.1).of(100)
  end
end
