require "rails_helper"

# 29 Dec 2026 check: a manager limited to the Main branch is refused North's own reports (403 branch.not_allowed) and
# no longer sees North in the branch comparison, but could still read North's sales through a scheduled report: the
# schedules took any branch_id and were opened by id whatever their branch. POST /report_schedules with North's id
# answered 201, and its preview "Karachi Grill, North: Peek (...) | Orders 1, sales Rs 522"; the same schedule would
# have sent North's figures to the manager's own email every day.
RSpec.describe "Scheduled reports for a member limited to some branches", type: :request do
  let!(:owner) { signup_business(name: "Karachi Grill") }
  let(:biz) { owner.business }
  let(:main) { within(biz) { Branch.find_by!(is_main: true) } }
  let!(:m) { build_menu!(biz) }
  let(:day) { today_for(biz) }
  let(:headers) { auth_headers(owner) }
  let!(:north) do
    api_post "/api/v1/branches", { name: "North", code: "NTH" }, headers: headers
    expect(response).to have_http_status(:created), response.body
    json[:id]
  end

  before { within(biz) { PaymentMethod.seed_defaults!(biz) unless PaymentMethod.exists? } }

  def manager!(branch_ids)
    role_id = within(biz) { Role.find_by!(system_key: "manager").id }
    api_post "/api/v1/staff", { name: "Branch Manager", email: "mgr-#{SecureRandom.hex(3)}@example.com", password: "password123", role_id: role_id, all_branches: false, branch_ids: branch_ids }, headers: headers
    expect(response).to have_http_status(:created), response.body
    expect(json).to include(all_branches: false, branch_ids: branch_ids)
    within(biz) { Membership.find(json[:id]) }
  end

  # One paid order yesterday at the branch named (Main without one), so today's daily report has it.
  def sale_yesterday!(product, at: nil)
    travel_to(Time.current - 1.day) do
      hs = at ? auth_headers(owner).merge("X-Branch-Id" => at) : auth_headers(owner)
      api_post "/api/v1/orders", { order_type: "walk_in", lines: [ { product_id: product.id } ], place: true }, headers: hs
      expect(response).to have_http_status(:created), response.body
      api_post "/api/v1/orders/#{json[:id]}/payments", { payments: [ { method_code: "cash", amount_minor: json[:total_minor] } ] }, headers: hs
      expect(response).to have_http_status(:created), response.body
    end
  end

  def schedule_params(name, branch_id) = { name: name, kind: "daily_summary", cadence: "daily", channel: "email", hour: 9, recipients: [ "me@example.com" ], branch_id: branch_id }

  def schedule!(name, branch_id, as: owner)
    api_post "/api/v1/report_schedules", schedule_params(name, branch_id), headers: auth_headers(as)
    expect(response).to have_http_status(:created), response.body
    json[:id]
  end

  def refused!(words)
    expect(response).to have_http_status(:forbidden), response.body
    expect(json[:error][:code]).to eq("branch.record_not_allowed")
    expect(json[:error][:message]).to include(words)
    # Not the code and branch_id of a refused top-bar branch: the admin answers those by leaving the branch picked.
    expect(json[:error][:details]).to be_nil
  end

  def stored(id) = within(biz) { ReportSchedule.find_by(id: id) }
  def names(as) = get("/api/v1/report_schedules", headers: auth_headers(as)) && json[:data].map { |s| s[:name] }

  context "a manager limited to Main" do
    let!(:manager) { manager!([ main.id ]) }
    let(:mh) { auth_headers(manager) }

    before do
      sale_yesterday!(m[:burger], at: north)
      sale_yesterday!(m[:chai])
    end

    it "cannot make a schedule for North, and can for Main and for all branches (which is made from Main)" do
      get "/api/v1/reports/overview?from=#{day - 1}&to=#{day - 1}", headers: mh.merge("X-Branch-Id" => north)
      expect(response).to have_http_status(:forbidden) # the API already refuses North's own reports

      api_post "/api/v1/report_schedules", schedule_params("Peek", north), headers: mh
      refused!("You do not work at North. Pick one of your own branches")
      expect(within(biz) { ReportSchedule.count }).to eq(0)

      mine = schedule!("Main daily", main.id, as: manager)
      all = schedule!("All daily", nil, as: manager)
      [ mine, all ].each do |id|
        get "/api/v1/report_schedules/#{id}/preview", headers: mh
        expect(response).to have_http_status(:ok), response.body
        expect(json[:text].lines.first).to start_with("Karachi Grill, Main:")
        expect(json[:text]).to include("Orders 1, sales Rs 93")
      end
    end

    it "cannot move a schedule of Main to North" do
      mine = schedule!("Main daily", main.id, as: manager)
      api_patch "/api/v1/report_schedules/#{mine}", { branch_id: north }, headers: mh
      refused!("You do not work at North")
      expect(stored(mine)).to have_attributes(branch_id: main.id, name: "Main daily")
      api_patch "/api/v1/report_schedules/#{mine}", { name: "Main every day", hour: 10 }, headers: mh
      expect(response).to have_http_status(:ok), response.body
      expect(stored(mine)).to have_attributes(branch_id: main.id, name: "Main every day", hour: 10)
    end

    it "does not see, preview, send, change or delete the owner's schedule for North" do
      theirs = schedule!("North daily", north)
      schedule!("Main daily", main.id)
      schedule!("All daily", nil)
      expect(names(owner)).to eq([ "All daily", "Main daily", "North daily" ])
      expect(names(manager)).to eq([ "All daily", "Main daily" ])

      get "/api/v1/report_schedules/#{theirs}/preview", headers: mh
      refused!("North daily is a report of a branch you do not work at")
      expect(response.body).not_to include("sales Rs")
      expect { api_post "/api/v1/report_schedules/#{theirs}/run", {}, headers: mh }.not_to have_enqueued_mail
      refused!("North daily is a report of a branch you do not work at")
      api_patch "/api/v1/report_schedules/#{theirs}", { recipients: [ "manager@example.com" ] }, headers: mh
      refused!("North daily")
      delete "/api/v1/report_schedules/#{theirs}", headers: mh
      refused!("North daily")
      expect(stored(theirs)).to have_attributes(name: "North daily", branch_id: north, recipients: [ "me@example.com" ], last_run_at: nil)

      # The owner, who works at every branch, is not held up by any of this.
      get "/api/v1/report_schedules/#{theirs}/preview", headers: headers
      expect(response).to have_http_status(:ok), response.body
      expect(json[:text]).to include("Karachi Grill, North:").and include("Orders 1, sales Rs 522")
      expect { api_post "/api/v1/report_schedules/#{theirs}/run", {}, headers: headers }.to have_enqueued_mail(ReportMailer, :scheduled)
      expect(response).to have_http_status(:ok), response.body
    end
  end

  context "a manager limited to North" do
    let!(:manager) { manager!([ north ]) }
    let(:mh) { auth_headers(manager) }

    before do
      sale_yesterday!(m[:burger], at: north)
      sale_yesterday!(m[:chai])
    end

    it "has schedules for North, and none for all branches: those are made from Main" do
      all = schedule!("All daily", nil)
      api_post "/api/v1/report_schedules", schedule_params("Everything", nil), headers: mh
      refused!("A report for all branches is made from Main, where you do not work. Pick one of your own branches")
      get "/api/v1/report_schedules/#{all}/preview", headers: mh
      refused!("All daily is a report of a branch you do not work at")

      mine = schedule!("North daily", north, as: manager)
      expect(names(manager)).to eq([ "North daily" ])
      get "/api/v1/report_schedules/#{mine}/preview", headers: mh
      expect(response).to have_http_status(:ok), response.body
      expect(json[:text]).to include("Karachi Grill, North:").and include("Orders 1, sales Rs 522")
      api_patch "/api/v1/report_schedules/#{mine}", { branch_id: nil }, headers: mh
      refused!("A report for all branches is made from Main")
      expect(stored(mine).branch_id).to eq(north)
    end
  end
end
