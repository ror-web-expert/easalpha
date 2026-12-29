require "rails_helper"

# 29 Dec 2026 check of the billing lifecycle fixes: what the first days after the job is switched on look like when
# the button is pressed twice, when an owner left a choice of another plan unpaid, when a business's step fails, when
# a payment was reported but not confirmed yet, and when the only reminder is weeks old. Run as the job worker runs
# on production: the easalpha_app role under Row-Level Security.
RSpec.describe "Billing lifecycle after the 29 Dec 2026 check", type: :request do
  let!(:owner) { signup_business(name: "Lahore Tikka") }
  let(:biz) { owner.business }
  let(:headers) { auth_headers(owner) }
  let(:admin) { create(:super_admin) }

  before { owner.user.update!(phone: "+923001234567") }

  def super_headers
    api_post "/api/v1/super/login", { email: admin.email, password: "supersecret1" }
    { "Authorization" => "Bearer #{json[:access_token]}" }
  end

  def stored = Business.find(biz.id)
  def sub = within(biz) { Subscription.order(created_at: :desc).first }
  def notices(kind) = within(biz) { Notification.where(kind: kind).order(:created_at).pluck(:title) }
  def overdue_messages = within(biz) { WhatsappMessage.where(business_id: biz.id, template_name: "invoice_due").order(:created_at).map(&:variables) }
  def invoices = within(biz) { Invoice.order(:created_at).map { |i| [ i.period_label, i.status, i.amount_minor ] } }
  def unpaid = within(biz) { Invoice.unpaid.order(:created_at).to_a }
  def run_job(*args) = as_app_role { BillingLifecycleJob.perform_now(*args) }
  def morning(date) = date.to_date.in_time_zone + 6.hours

  def pay!(plan = "pro", cycle = "monthly")
    within(biz) { Billing::Issuer.confirm!(Billing::Issuer.issue!(biz, plan: Plan.find_by!(code: plan), cycle: cycle, subscription: Subscription.order(created_at: :desc).first)) }
  end

  def choose!(plan, cycle, tills: 1)
    api_post "/api/v1/billing/choose_plan", { plan_code: plan, cycle: cycle, tills: tills }, headers: headers
    expect(response).to have_http_status(:created), response.body
    json[:invoice]
  end

  def report!(inv, reference = "TXN-1")
    api_post "/api/v1/billing/invoices/#{inv[:id]}/report_payment", { method: "jazzcash", reference: reference }, headers: headers
    expect(response).to have_http_status(:ok), response.body
  end

  describe "the renewal invoice" do
    # Switch-on day: the button is pressed and the schedule also runs, or the button is pressed twice.
    it "is not overdue on the day it is issued, however often the lifecycle runs that day" do
      pay!("pro", "monthly")
      within(biz) { Subscription.order(created_at: :desc).first.update!(current_period_end: 1.day.ago) }

      run_job
      run_job
      run_job(biz.id)
      expect(invoices.last).to eq([ "Pro #{Date.current.strftime('%B %Y')}", "open", 3_649_00 ])
      expect(unpaid.size).to eq(1)
      expect(stored.status).to eq("active")
      expect(sub).to have_attributes(status: "active", grace_ends_on: nil)
      expect(notices("invoice_due")).not_to include("Payment overdue")

      travel_to(morning(Date.current + 1)) do
        run_job
        run_job
        expect(stored.status).to eq("grace")
        expect(sub.grace_ends_on).to eq(Date.current + Billing::Lifecycle::GRACE_DAYS)
        expect(notices("invoice_due").count("Payment overdue")).to eq(1)
      end
    end

    # A business on Pro monthly looks at Business yearly on day 5, gets the invoice and never pays it.
    it "is for the plan the business is on when a choice of another plan was left unpaid" do
      pay!("pro", "monthly")
      period_end = sub.current_period_end
      travel(5.days) { choose!("business", "yearly") }
      expect(sub.plan.code).to eq("pro")

      travel_to(morning(period_end + 1.day)) do
        run_job
        expect(stored.status).to eq("active")
        expect(invoices.last(2)).to eq([ [ "Business yearly", "void", 65_690_00 ], [ "Pro #{Date.current.strftime('%B %Y')}", "open", 3_649_00 ] ])
        expect(unpaid.sole.lines.first).to include("plan_code" => "pro", "cycle" => "monthly")
      end
      travel_to(morning(period_end + 2.days)) do
        run_job
        expect(stored.status).to eq("grace")
        expect(overdue_messages.last).to include("number" => unpaid.sole.number, "amount" => 3649)
      end
    end

    it "leaves a choice of another plan that is not past its due date open beside it" do
      pay!("pro", "monthly")
      period_end = sub.current_period_end
      travel_to(period_end - 2.days) { choose!("business", "yearly") }

      travel_to(morning(period_end + 1.day)) do
        run_job
        expect(invoices.last(2)).to eq([ [ "Business yearly", "open", 65_690_00 ], [ "Pro #{Date.current.strftime('%B %Y')}", "open", 3_649_00 ] ])
        expect(stored.status).to eq("active")
      end
      travel_to(morning(period_end + 2.days)) do
        run_job
        expect(stored.status).to eq("grace")
        expect(overdue_messages.last).to include("amount" => 3649) # the renewal, not the choice the owner may still pay
        expect(unpaid.size).to eq(2)
      end
    end

    it "is replaced by the plan the owner chooses after the period ended, and that invoice is the one overdue" do
      pay!("pro", "monthly")
      period_end = sub.current_period_end
      travel_to(morning(period_end + 1.day)) do
        run_job
        chosen = choose!("business", "yearly") # a few hours after the renewal invoice came
        expect(invoices.last(2).map { |i| i[1] }).to eq(%w[void open])
        run_job
        expect(stored.status).to eq("active")
        expect(unpaid.map(&:id)).to eq([ chosen[:id] ])
      end
      travel_to(morning(period_end + 2.days)) do
        run_job
        expect(stored.status).to eq("grace")
        expect(unpaid.size).to eq(1) # no Pro invoice issued behind the owner's back
        expect(overdue_messages.last).to include("amount" => 65_690)
      end
    end

    it "is not issued while an invoice the owner reported as paid waits, and that invoice is never voided" do
      pay!("pro", "monthly")
      period_end = sub.current_period_end
      reported = travel(5.days) { choose!("business", "yearly").tap { |inv| report!(inv) } }

      travel_to(morning(period_end + 1.day)) do
        run_job
        expect(unpaid.map { |i| [ i.id, i.status ] }).to eq([ [ reported[:id], "reported" ] ])
      end
    end

    # An invoice issued before 29 Dec 2026 names no plan on its line: it stands for the subscription's plan, as before.
    it "is not issued a second time when an older invoice without a plan on its line is unpaid" do
      pay!("pro", "monthly")
      period_end = sub.current_period_end
      old = travel(5.days) do
        within(biz) { Invoice.create!(business: biz, subscription: Subscription.order(created_at: :desc).first, amount_minor: 3_649_00, currency: "PKR", due_on: Date.current + 7, status: "open", period_label: "Pro", lines: [ { description: "Pro", amount_minor: 3_649_00 } ]) }
      end

      travel_to(morning(period_end + 1.day)) do
        run_job
        expect(unpaid.map(&:id)).to eq([ old.id ])
        expect(stored.status).to eq("grace")
        expect(overdue_messages.last).to include("number" => old.number)
      end
    end
  end

  describe "a business whose step fails" do
    let!(:second) { signup_business(name: "Second Grill").business }
    let!(:third) { signup_business(name: "Third Cafe").business }

    before do
      [ biz, second, third ].each { |b| b.update!(trial_ends_on: Date.current + 3) }
      allow(Billing::Lifecycle).to receive(:run_for).and_wrap_original do |original, business, **options|
        raise ActiveRecord::RecordInvalid.new(business) if [ biz.id, third.id ].include?(business.id)
        original.call(business, **options)
      end
    end

    it "is handed back by the job with its name and the cause" do
      failed = run_job
      expect(failed.map { |f| f[:name] }).to contain_exactly("Lahore Tikka", "Third Cafe")
      expect(failed.map { |f| f[:id] }).to contain_exactly(biz.id, third.id)
      expect(failed.map { |f| f[:error] }).to all(include("RecordInvalid"))
      expect(Business.find(second.id).trial_reminder_3_at).to be_present # the others still ran
    end

    # The super panel's button sends no business: it answered 204 and the page said "Billing lifecycle ran".
    it "is named in the answer of the super panel's button" do
      hs = super_headers
      as_app_role { api_post "/api/v1/super/billing/run_lifecycle", {}, headers: hs }
      expect(response).to have_http_status(:ok), response.body
      expect(json[:failed].map { |f| f[:name] }).to contain_exactly("Lahore Tikka", "Third Cafe")
      expect(json[:failed].map { |f| f[:id] }).to contain_exactly(biz.id, third.id)
      expect(Business.find(second.id).trial_reminder_3_at).to be_present
    end
  end

  it "answers the super panel's button with an empty list when every business ran" do
    hs = super_headers
    as_app_role { api_post "/api/v1/super/billing/run_lifecycle", {}, headers: hs }
    expect(response).to have_http_status(:ok), response.body
    expect(json).to eq(failed: [])
  end

  describe "a payment the owner reported and EasAlpha has not confirmed yet" do
    it "holds read-only off at the end of a trial for the days EasAlpha has to confirm it" do
      ends = Date.current + 7
      biz.update!(trial_ends_on: ends)
      run_job # the reminder a week before
      inv = travel_to(ends.in_time_zone + 21.hours) { choose!("pro", "monthly").tap { |i| report!(i) } } # paid on the last evening

      travel_to(morning(ends + 1)) do
        run_job
        expect(stored.status).to eq("trial")
      end
      travel_to(morning(ends + Billing::Lifecycle::REPORTED_HOLD_DAYS)) do
        run_job
        expect(stored.status).to eq("trial") # the last day of the hold
      end
      travel_to(morning(ends + Billing::Lifecycle::REPORTED_HOLD_DAYS + 1)) do
        run_job
        expect(stored.status).to eq("read_only") # nobody confirmed it: the hold is over
        api_post "/api/v1/super/invoices/#{inv[:id]}/confirm", {}, headers: super_headers
        expect(stored.status).to eq("active")
      end
    end

    it "holds read-only off at the end of grace too" do
      pay!("pro", "monthly")
      period_end = sub.current_period_end
      travel_to(morning(period_end + 1.day)) { run_job } # the renewal invoice
      travel_to(morning(period_end + 2.days)) { run_job } # grace
      grace_ends = sub.grace_ends_on
      expect(stored.status).to eq("grace")
      travel_to(grace_ends.in_time_zone + 21.hours) { report!({ id: unpaid.sole.id }) }

      travel_to(morning(grace_ends + 1)) do
        run_job
        expect(stored.status).to eq("grace")
      end
      travel_to(morning(grace_ends + Billing::Lifecycle::REPORTED_HOLD_DAYS + 1)) do
        run_job
        expect(stored.status).to eq("read_only")
      end
    end

    it "does not hold anything off when it was reported long ago" do
      biz.update!(trial_ends_on: Date.current + 7)
      run_job
      report!(choose!("pro", "monthly"))
      travel_to(morning(Date.current + 8)) do
        run_job
        expect(stored.status).to eq("read_only")
      end
    end
  end

  describe "a trial whose only reminder is weeks old" do
    # The button is pressed once a week before the trial ends; nothing runs again until the schedule is switched on.
    it "is warned again and has a week from the new message" do
      biz.update!(trial_ends_on: Date.current + 7)
      run_job(biz.id)
      expect(notices("trial_reminder")).to eq([ "Trial ends in 7 days" ])
      first_run = Date.current + 35 # 28 days after the trial ended
      deadline = first_run + Billing::Lifecycle::NOTICE_DAYS

      travel_to(morning(first_run)) do
        run_job
        run_job
        expect(stored.status).to eq("trial")
        expect(notices("trial_reminder")).to eq([ "Trial ends in 7 days", "Trial ended: choose a plan by #{deadline.strftime('%-d %b %Y')}" ])
      end
      travel_to(morning(deadline)) do
        run_job
        expect(stored.status).to eq("trial") # the last day of the notice
      end
      travel_to(morning(deadline + 1)) do
        run_job
        expect(stored.status).to eq("read_only")
        expect(notices("trial_reminder").size).to eq(2)
      end
    end

    it "still ends on a reminder that is not older than two weeks" do
      biz.update!(trial_ends_on: Date.current + 7)
      run_job
      travel_to(morning(Date.current + Billing::Lifecycle::WARNING_STANDS_DAYS)) do
        run_job
        expect(stored.status).to eq("read_only")
        expect(notices("trial_reminder")).to eq([ "Trial ends in 7 days" ])
      end
    end
  end
end
