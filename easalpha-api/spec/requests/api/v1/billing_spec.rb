require "rails_helper"

RSpec.describe "Billing, onboarding, support, alerts", type: :request do
  let!(:owner) { signup_business }
  let(:biz) { owner.business }
  let(:headers) { auth_headers(owner) }

  it "shows the plan, usage and invoices, lets the owner choose a plan, report payment, and EasAlpha confirms it" do
    get "/api/v1/billing", headers: headers
    expect(response).to have_http_status(:ok)
    expect(json[:plans].map { |p| p[:code] }).to eq(%w[starter pro business])
    expect(json[:usage][:staff][:used]).to eq(1)
    expect(json[:business][:status]).to eq("trial")

    api_post "/api/v1/billing/choose_plan", { plan_code: "business", cycle: "yearly", tills: 3 }, headers: headers
    expect(response).to have_http_status(:created)
    inv = json[:invoice]
    expect(inv[:amount_minor]).to eq(6_569_00 * 10)            # yearly = 10 months; Business includes unlimited tills, so no extra
    expect(inv[:currency]).to eq("PKR")
    expect(inv[:status]).to eq("open")
    api_post "/api/v1/billing/invoices/#{inv[:id]}/report_payment", { method: "jazzcash", reference: "TXN123" }, headers: headers
    expect(json[:status]).to eq("reported")

    admin = create(:super_admin)
    api_post "/api/v1/super/login", { email: admin.email, password: "supersecret1" }
    super_headers = { "Authorization" => "Bearer #{json[:access_token]}" }
    get "/api/v1/super/invoices?status=reported", headers: super_headers
    expect(json[:data].size).to eq(1)
    api_post "/api/v1/super/invoices/#{inv[:id]}/confirm", {}, headers: super_headers
    expect(response).to have_http_status(:ok)
    expect(json[:business_status]).to eq("active")
    get "/api/v1/billing", headers: headers
    expect(json[:subscription][:status]).to eq("active")
    expect(json[:subscription][:plan_code]).to eq("business")
    expect(json[:business][:plan][:code]).to eq("business")
    expect(Time.parse(json[:subscription][:current_period_end].to_s)).to be > 12.months.from_now  # yearly during trial adds a free month
  end

  it "starts a new account on the Business plan for 40 days, reminds 7, 3 and 1 day before the end and makes it read-only after" do
    expect(biz.plan.code).to eq("business")
    expect(biz.trial_ends_on).to eq(Date.current + 40)
    owner.user.update!(phone: "+923001234567")
    reminders = -> { within(biz) { WhatsappMessage.where(business_id: biz.id, template_name: "trial_reminder").count } }
    biz.update!(trial_ends_on: Date.current + 10)
    BillingLifecycleJob.perform_now(biz.id)
    expect(reminders.call).to eq(0)
    biz.update!(trial_ends_on: Date.current + 7)
    BillingLifecycleJob.perform_now(biz.id)
    BillingLifecycleJob.perform_now(biz.id)
    expect(reminders.call).to eq(1)
    # The job missed some days: the 3-day and 1-day reminders fall due together and go out as one message.
    biz.update!(trial_ends_on: Date.current + 1)
    BillingLifecycleJob.perform_now(biz.id)
    expect(reminders.call).to eq(2)
    BillingLifecycleJob.perform_now(biz.id)
    expect(reminders.call).to eq(2)
    expect(biz.reload).to have_attributes(trial_reminder_7_at: be_present, trial_reminder_3_at: be_present, trial_reminder_1_at: be_present)
    # Read-only comes the day after the trial ends, and never sooner than a week after the first reminder
    # (Billing::Lifecycle::NOTICE_DAYS, 29 Dec 2026). This example sent its reminders today, so the clock moves on.
    travel_to(8.days.from_now) do
      biz.update!(trial_ends_on: Date.current - 1)
      BillingLifecycleJob.perform_now(biz.id)
    end
    expect(biz.reload.status).to eq("read_only")
    get "/api/v1/me", headers: headers
    expect(json[:business][:read_only]).to be true
    api_post "/api/v1/menus", { name: "X" }, headers: headers
    expect(response).to have_http_status(:forbidden)
    expect(json[:error][:code]).to eq("business.read_only")
    get "/api/v1/menus", headers: headers
    expect(response).to have_http_status(:ok)
  end

  # Paddle signs every event with the webhook secret; the API refuses unsigned ones (29 Oct 2026 review).
  def paddle_post(body, secret: "paddle-test-secret")
    raw = body.to_json
    ts = Time.current.to_i
    post "/api/v1/webhooks/paddle", params: raw, headers: { "Content-Type" => "application/json", "Paddle-Signature" => "ts=#{ts};h1=#{OpenSSL::HMAC.hexdigest('SHA256', secret, "#{ts}:#{raw}")}" }
  end

  it "activates through the Paddle webhook and goes to grace then read-only when an invoice stays unpaid" do
    old = ENV["PADDLE_WEBHOOK_SECRET"]
    ENV["PADDLE_WEBHOOK_SECRET"] = "paddle-test-secret"
    # The payment activates (29 Dec 2026): a subscription event alone grants no period (paddle_webhook_spec.rb).
    paddle_post({ event_type: "transaction.completed", data: { id: "txn_1", status: "completed", subscription_id: "sub_1", custom_data: { business_id: biz.id, plan_code: "pro", cycle: "monthly" } } })
    ENV["PADDLE_WEBHOOK_SECRET"] = old
    expect(response).to have_http_status(:ok)
    expect(biz.reload.status).to eq("active")
    within(biz) do
      sub = Subscription.order(created_at: :desc).first
      expect(sub.provider).to eq("paddle")
      sub.update!(current_period_end: 2.days.ago)
      Billing::Issuer.issue!(biz, plan: sub.plan, cycle: "monthly", subscription: sub)
    end
    BillingLifecycleJob.perform_now(biz.id)
    expect(biz.reload.status).to eq("active") # an invoice is overdue from the day after it was issued (29 Dec 2026 check)
    travel 1.day do
      BillingLifecycleJob.perform_now(biz.id)
      expect(biz.reload.status).to eq("grace")
      within(biz) { Subscription.order(created_at: :desc).first.update!(grace_ends_on: Date.current - 1) }
      BillingLifecycleJob.perform_now(biz.id)
      expect(biz.reload.status).to eq("read_only")
    end
  end

  it "loads a sample menu once and reports onboarding status" do
    api_post "/api/v1/onboarding/sample_menu", {}, headers: headers
    expect(response).to have_http_status(:created)
    expect(json[:products]).to eq(13)
    api_post "/api/v1/onboarding/sample_menu", {}, headers: headers
    expect(response).to have_http_status(:conflict)
    get "/api/v1/onboarding/status", headers: headers
    expect(json[:items].find { |i| i[:key] == "menu" }[:done]).to be true
    expect(json[:trial_days_left]).to be_between(39, 40)
  end

  it "support access needs the owner's approval, expires, and is audited" do
    admin = create(:super_admin)
    api_post "/api/v1/super/login", { email: admin.email, password: "supersecret1" }
    super_headers = { "Authorization" => "Bearer #{json[:access_token]}" }
    api_post "/api/v1/super/support_sessions", { business_id: biz.id, reason: "Printer problem ticket 42" }, headers: super_headers
    expect(response).to have_http_status(:created)
    sid = json[:id]
    api_post "/api/v1/super/support_sessions/#{sid}/token", {}, headers: super_headers
    expect(response).to have_http_status(:forbidden)
    get "/api/v1/support_sessions", headers: headers
    expect(json[:data].first[:status]).to eq("requested")
    api_post "/api/v1/support_sessions/#{sid}/approve", {}, headers: headers
    api_post "/api/v1/super/support_sessions/#{sid}/token", {}, headers: super_headers
    expect(response).to have_http_status(:ok)
    get "/api/v1/me", headers: { "Authorization" => "Bearer #{json[:access_token]}" }
    expect(json[:business][:id]).to eq(biz.id)
    # In the owner panel's Activity, not in the store's own Audit Logs (31 Dec 2026).
    get "/api/v1/audit_logs?action_name=store_open", headers: headers
    expect(json[:data]).to eq([])
    get "/api/v1/super/activity?by=super&action_name=store_open&business_id=#{biz.id}", headers: super_headers
    expect(json[:data].first[:after][:support_login]).to eq(admin.email)
  end

  it "alerts the owner on a big void and lists WhatsApp templates and messages" do
    owner.user.update!(phone: "+923001234567")
    within(biz) { biz.update!(settings: { "big_void_alert_minor" => 1_000 }) }
    m = build_menu!(biz)
    api_post "/api/v1/orders", { order_type: "walk_in", lines: [ { product_id: m[:burger].id } ], place: true }, headers: headers
    api_post "/api/v1/orders/#{json[:id]}/void", { reason: "Wrong order" }, headers: headers
    within(biz) do
      expect(Notification.where(kind: "big_void").count).to eq(1)
      expect(WhatsappMessage.where(business_id: biz.id, template_name: "alert_big_void").count).to eq(1)
    end
    WhatsappTemplate.seed_defaults!
    get "/api/v1/whatsapp/templates", headers: headers
    expect(json[:data].map { |t| t[:name] }).to include("login_otp", "digital_receipt", "trial_reminder")
    get "/api/v1/whatsapp/messages", headers: headers
    expect(json[:data].first[:template_name]).to eq("alert_big_void")
    get "/api/v1/whatsapp/usage", headers: headers
    expect(json[:used]).to eq(1)
  end

  it "charges every plan 27% less and keeps the price before the discount as the list price (25 Dec 2026)" do
    Plan.seed!
    got = Plan.order(:sort_order).map { |p| [ p.code, p.price_pkr_minor, p.list_price_pkr_minor, p.price_usd_minor, p.list_price_usd_minor ] }
    expect(got).to eq([ [ "starter", 1_825_00, 2_500_00, 13_87, 19_00 ], [ "pro", 3_649_00, 4_999_00, 28_47, 39_00 ], [ "business", 6_569_00, 8_999_00, 50_37, 69_00 ] ])
    Plan.find_each do |p|
      expect(p.price_pkr_minor).to eq((p.list_price_pkr_minor * (100 - Plan::DISCOUNT_PERCENT) / 10_000.0).floor * 100) # whole rupees
      expect(p.price_usd_minor).to eq((p.list_price_usd_minor * (100 - Plan::DISCOUNT_PERCENT) / 100.0).round)          # whole cents
    end
    starter = Plan.find_by!(code: "starter")
    expect(Billing::Issuer.price_for(starter, cycle: "yearly", currency: "PKR", tills: 2)).to eq(1_825_00 * 10)
    expect(Billing::Issuer.price_for(starter, cycle: "monthly", currency: "USD", tills: 2)).to eq(13_87)
  end

  it "gives Starter 2 tills, 10 staff and riders, and Pro 2 branches (25 Dec 2026)" do
    starter, pro = Plan.find_by!(code: "starter"), Plan.find_by!(code: "pro")
    expect(starter.limits).to include("tills" => 2, "staff" => 10, "branches" => 1)
    expect(starter.feature?("riders")).to be(true)
    expect(pro.limits).to include("tills" => 10, "branches" => 2)
    expect(pro.feature?("multi_branch")).to be(true)
    # the branch limit is the plan's: Pro opens a second branch and refuses a third
    within(owner.business) { owner.business.update!(plan: pro) }
    have = within(owner.business) { Branch.active.count }
    (2 - have).times { |i| api_post "/api/v1/branches", { name: "Branch #{i + 2}" }, headers: headers; expect(response).to have_http_status(:created) }
    api_post "/api/v1/branches", { name: "One too many" }, headers: headers
    expect(response).to have_http_status(:forbidden)
    expect(json[:error][:code]).to eq("plan.limit")
  end

  it "includes 10 tills on Pro and unlimited tills on Business (17 Oct 2026)" do
    pro, business = Plan.find_by!(code: "pro"), Plan.find_by!(code: "business")
    expect(pro.limits["tills"]).to eq(10)
    expect(business.limits).to include("tills" => nil, "branches" => 20)
    expect(Billing::Issuer.price_for(pro, cycle: "monthly", currency: "PKR", tills: 10)).to eq(3_649_00)
    expect(Billing::Issuer.price_for(pro, cycle: "monthly", currency: "PKR", tills: 12)).to eq(3_649_00 + 2 * 1_000_00)
    expect(Billing::Issuer.price_for(business, cycle: "monthly", currency: "PKR", tills: 40)).to eq(6_569_00)
    within(biz) do
      biz.update!(plan: business)
      inv = Billing::Issuer.issue!(biz, plan: business, cycle: "monthly", tills: 40)
      expect(inv.lines.map { |l| l["description"] }.grep(/Extra tills/)).to be_empty
    end
  end
end
