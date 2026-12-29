require "rails_helper"

# 29 Dec 2026 review: the Paddle webhook treated subscription.activated, subscription.updated and
# transaction.completed all as a fresh activation. One payment was applied twice (the second time after the trial, so
# the free month of a yearly plan was lost), a redelivered event applied it again, an update that reported a failed
# renewal (past_due) granted a new paid period, and the transaction's id replaced the subscription's as provider_ref.
RSpec.describe "Paddle webhook", type: :request do
  let!(:owner) { signup_business }
  let(:biz) { owner.business }
  let(:secret) { "paddle-test-secret" }

  around do |example|
    old = ENV["PADDLE_WEBHOOK_SECRET"]
    ENV["PADDLE_WEBHOOK_SECRET"] = secret
    example.run
  ensure
    ENV["PADDLE_WEBHOOK_SECRET"] = old
  end

  def paddle_post(event_type, data)
    raw = { event_type: event_type, data: data }.to_json
    ts = Time.current.to_i
    post "/api/v1/webhooks/paddle", params: raw, headers: { "Content-Type" => "application/json", "Paddle-Signature" => "ts=#{ts};h1=#{OpenSSL::HMAC.hexdigest('SHA256', secret, "#{ts}:#{raw}")}" }
    expect(response).to have_http_status(:ok), response.body
  end

  def custom(cycle = "monthly", plan = "pro") = { business_id: biz.id, plan_code: plan, cycle: cycle }
  def subscription_event(status, cycle = "monthly") = { id: "sub_01abc", status: status, custom_data: custom(cycle) }
  def transaction(id, cycle = "monthly", origin: "web", **more) = { id: id, status: "completed", subscription_id: "sub_01abc", origin: origin, custom_data: custom(cycle), details: { totals: { grand_total: "2847" } } }.merge(more)
  def sub = Tenancy::Context.with(biz) { Subscription.order(created_at: :desc).first }
  def paddle_payments = ActiveRecord::Base.connection.select_rows("SELECT reference, amount_minor FROM payments_received WHERE business_id = #{ActiveRecord::Base.connection.quote(biz.id)} AND method = 'paddle' ORDER BY created_at")

  it "applies one payment once: a yearly plan paid in the trial keeps its free month and the subscription's id" do
    paddle_post "subscription.activated", subscription_event("active", "yearly")
    paddle_post "transaction.completed", transaction("txn_01xyz", "yearly")
    expect(biz.reload.status).to eq("active")
    expect(sub).to have_attributes(status: "active", billing_cycle: "yearly", provider: "paddle", provider_ref: "sub_01abc")
    expect(sub.current_period_end).to be_within(5.seconds).of(13.months.from_now)
    # Paddle delivers an event again when our answer was slow or lost
    period_end = sub.current_period_end
    travel 2.minutes do
      paddle_post "transaction.completed", transaction("txn_01xyz", "yearly")
      paddle_post "subscription.activated", subscription_event("active", "yearly")
    end
    expect(sub.current_period_end).to be_within(1.second).of(period_end)
    expect(paddle_payments).to eq([ [ "txn_01xyz", 2847 ] ])
  end

  it "activates on the payment whichever of the two events arrives first" do
    paddle_post "transaction.completed", transaction("txn_01xyz")
    paddle_post "subscription.activated", subscription_event("active")
    expect(biz.reload.status).to eq("active")
    expect(sub).to have_attributes(status: "active", provider: "paddle", provider_ref: "sub_01abc")
    expect(sub.current_period_end).to be_within(5.seconds).of(1.month.from_now)
  end

  it "voids the invoice of ours that was open for the period the card paid" do
    api_post "/api/v1/billing/choose_plan", { plan_code: "pro", cycle: "monthly", tills: 1 }, headers: auth_headers(owner)
    expect(response).to have_http_status(:created), response.body
    invoice_id = json[:invoice][:id]
    paddle_post "transaction.completed", transaction("txn_01xyz")
    expect(Tenancy::Context.with(biz) { Invoice.find(invoice_id).status }).to eq("void")
  end

  it "grants no period for a subscription event alone" do
    paddle_post "subscription.activated", subscription_event("active")
    expect(biz.reload.status).to eq("trial")
    expect(sub).to have_attributes(status: "trialing", provider: "paddle", provider_ref: "sub_01abc")
  end

  it "moves a business whose renewal failed to grace, once, and gives no new period" do
    paddle_post "transaction.completed", transaction("txn_01xyz")
    period_end = sub.current_period_end
    travel_to(period_end + 2.days) do
      paddle_post "subscription.updated", subscription_event("past_due")
      expect(biz.reload.status).to eq("grace")
      expect(sub).to have_attributes(status: "grace", grace_ends_on: Date.current + Billing::Lifecycle::GRACE_DAYS)
      expect(sub.current_period_end).to be_within(1.second).of(period_end)
    end
    grace_ends_on = sub.grace_ends_on
    travel_to(period_end + 4.days) do
      paddle_post "subscription.updated", subscription_event("past_due") # Paddle says it again at every retry
      expect(sub.grace_ends_on).to eq(grace_ends_on)
      # the retry succeeds: the renewal is paid
      paddle_post "transaction.completed", transaction("txn_02renew", origin: "subscription_recurring")
      expect(biz.reload.status).to eq("active")
      expect(sub).to have_attributes(status: "active", grace_ends_on: nil)
      expect(sub.current_period_end).to be_within(5.seconds).of(1.month.from_now)
    end
  end

  it "leaves the period alone when Paddle reports a change to an active subscription" do
    paddle_post "transaction.completed", transaction("txn_01xyz")
    period_end = sub.current_period_end
    travel 12.days do
      paddle_post "subscription.updated", subscription_event("active")
      paddle_post "subscription.updated", subscription_event("paused")
    end
    expect(biz.reload.status).to eq("active")
    expect(sub.current_period_end).to be_within(1.second).of(period_end)
  end

  it "gives no period for a completed transaction that is not a period's payment" do
    paddle_post "transaction.completed", transaction("txn_01xyz")
    period_end = sub.current_period_end
    travel 5.days do
      paddle_post "transaction.completed", transaction("txn_03card", origin: "subscription_payment_method_change", details: { totals: { grand_total: "0" } })
      paddle_post "transaction.completed", transaction("txn_04once", origin: "subscription_charge")
    end
    expect(sub.current_period_end).to be_within(1.second).of(period_end)
    expect(paddle_payments.map(&:first)).to eq([ "txn_01xyz" ])
  end

  # What production sees: the webhook runs as the app role with no business set, where Row-Level Security hides every
  # subscription. A renewal's transaction may carry no custom data, so its business is found by the subscription id.
  it "extends a renewal by the subscription's id, as the live server's database role" do
    paddle_post "transaction.completed", transaction("txn_01xyz")
    first_end = sub.current_period_end
    travel_to(first_end - 1.minute) do
      as_app_role { paddle_post "transaction.completed", { id: "txn_02renew", status: "completed", subscription_id: "sub_01abc", origin: "subscription_recurring" } }
    end
    expect(sub.plan.code).to eq("pro")
    expect(sub.current_period_end).to be_within(1.second).of(first_end + 1.month)
    expect(paddle_payments.map(&:first)).to eq(%w[txn_01xyz txn_02renew])
  end
end
