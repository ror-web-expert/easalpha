require "rails_helper"

# 29 Dec 2026 review: a payment confirmed before the paid period had ended started the new period that day, so the days
# already paid for were gone (renewing a week early cost a week), and the subscription moved to the plan chosen in the
# dialog before anything was paid, although the dialog says "The plan changes once it is paid".
RSpec.describe "Billing: paying before the period ends", type: :request do
  let!(:owner) { signup_business }
  let(:biz) { owner.business }
  let(:admin) { create(:super_admin) }

  def super_headers
    api_post "/api/v1/super/login", { email: admin.email, password: "supersecret1" }
    { "Authorization" => "Bearer #{json[:access_token]}" }
  end

  def sub = within(biz) { Subscription.order(created_at: :desc).first }

  # A new token each time: the examples move the clock past the life of the first one.
  def choose!(plan, cycle)
    api_post "/api/v1/billing/choose_plan", { plan_code: plan, cycle: cycle, tills: 1 }, headers: auth_headers(owner)
    expect(response).to have_http_status(:created), response.body
    json
  end

  def pay!(plan, cycle)
    inv = choose!(plan, cycle)[:invoice]
    api_post "/api/v1/super/invoices/#{inv[:id]}/confirm", {}, headers: super_headers
    expect(response).to have_http_status(:ok), response.body
    inv
  end

  it "adds the new month to the end of the paid one when the same plan is paid a week early" do
    pay!("pro", "monthly")
    first_start, first_end = sub.current_period_start, sub.current_period_end
    travel_to(first_end - 7.days) do
      pay!("pro", "monthly")
      expect(sub.current_period_end).to be_within(1.second).of(first_end + 1.month)
      expect(sub.current_period_start).to be_within(1.second).of(first_start)
      expect(sub.status).to eq("active")
    end
    # nothing falls due on the day the first month would have ended
    travel_to(first_end + 2.days) do
      BillingLifecycleJob.perform_now(biz.id)
      expect(biz.reload.status).to eq("active")
      expect(within(biz) { Invoice.unpaid.count }).to eq(0)
    end
  end

  it "adds a year to the end of the paid month when the same plan is paid yearly before the month ends" do
    pay!("pro", "monthly")
    first_end = sub.current_period_end
    travel_to(first_end - 10.days) do
      pay!("pro", "yearly")
      expect(sub.current_period_end).to be_within(1.second).of(first_end + 12.months) # no free month: the trial is over
      expect(sub.billing_cycle).to eq("yearly")
    end
  end

  it "starts from the day of payment when the period had already ended" do
    pay!("pro", "monthly")
    first_end = sub.current_period_end
    travel_to(first_end + 3.days) do
      pay!("pro", "monthly")
      expect(sub.current_period_start).to be_within(1.second).of(Time.current)
      expect(sub.current_period_end).to be_within(1.second).of(1.month.from_now)
    end
  end

  it "keeps a paying business on its plan until the invoice for another plan is paid" do
    pay!("starter", "monthly")
    travel 10.days do
      answer = choose!("pro", "yearly")
      expect(answer[:subscription]).to include(plan_code: "starter", billing_cycle: "monthly", status: "active")
      expect(sub.plan.code).to eq("starter")
      expect(biz.reload.plan.code).to eq("starter")
      api_post "/api/v1/super/invoices/#{answer[:invoice][:id]}/confirm", {}, headers: super_headers
      expect(sub.plan.code).to eq("pro")
      expect(sub.billing_cycle).to eq("yearly")
      expect(biz.reload.plan.code).to eq("pro")
    end
  end

  it "still changes the plan straight away during the trial" do
    answer = choose!("starter", "monthly")
    expect(answer[:subscription]).to include(plan_code: "starter", status: "trialing")
    expect(biz.reload.plan.code).to eq("starter")
    expect(biz.status).to eq("trial")
  end

  # Not decided yet (the pricing page says an upgrade costs "the difference for the rest of the period" and a
  # downgrade applies "at the next renewal"; neither is built). Until the owner decides, a different plan paid in
  # mid-period starts its own full period on the day it is confirmed, as before.
  it "starts a full period of the new plan on the day a change of plan is paid" do
    pay!("starter", "monthly")
    travel 10.days do
      inv = pay!("pro", "monthly")
      expect(inv[:amount_minor]).to eq(3_649_00)
      expect(sub.current_period_end).to be_within(1.second).of(1.month.from_now)
    end
  end
end
