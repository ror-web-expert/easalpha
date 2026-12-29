require "rails_helper"

# The billing lifecycle (trial reminders, trial end, renewal invoice, grace, read-only) as the job worker runs it on
# production: the easalpha_app role, which Row-Level Security binds, and no business set. On 29 Dec 2026 the job was
# in no schedule (config/recurring.yml); these examples are what it does the day it is switched on.
RSpec.describe BillingLifecycleJob, type: :request do
  let!(:owner) { signup_business(name: "Lahore Tikka") }
  let(:biz) { owner.business }

  before { owner.user.update!(phone: "+923001234567") }

  def stored = Business.find(biz.id)
  def sub = within(biz) { Subscription.order(created_at: :desc).first }
  def notices(kind) = within(biz) { Notification.where(kind: kind).order(:created_at).pluck(:title) }
  def messages(template) = within(biz) { WhatsappMessage.where(business_id: biz.id, template_name: template).order(:created_at).to_a }
  def run_job(*args) = as_app_role { described_class.perform_now(*args) }

  def pay!(plan = "pro", cycle = "monthly")
    within(biz) { Billing::Issuer.confirm!(Billing::Issuer.issue!(biz, plan: Plan.find_by!(code: plan), cycle: cycle, subscription: Subscription.order(created_at: :desc).first)) }
  end

  it "reminds a trial near its end and leaves a trial with more than a week alone" do
    run_job
    expect(messages("trial_reminder")).to be_empty
    expect(stored.status).to eq("trial")

    biz.update!(trial_ends_on: Date.current + 3)
    run_job
    run_job
    expect(messages("trial_reminder").size).to eq(1)
    expect(notices("trial_reminder")).to eq([ "Trial ends in 3 days" ])
    expect(stored).to have_attributes(status: "trial", trial_reminder_7_at: be_present, trial_reminder_3_at: be_present, trial_reminder_1_at: nil)
  end

  it "says today on the last day of the trial" do
    biz.update!(trial_ends_on: Date.current)
    run_job
    expect(notices("trial_reminder")).to eq([ "Trial ends today" ])
    expect(stored.status).to eq("trial")
  end

  it "makes a trial read-only the day after it ends when its owner was reminded in time" do
    travel_to(Date.current.in_time_zone + (Business::TRIAL_DAYS - 7).days + 6.hours) { run_job }
    expect(messages("trial_reminder").size).to eq(1)
    travel_to(Date.current.in_time_zone + Business::TRIAL_DAYS.days + 6.hours) do
      run_job
      expect(stored.status).to eq("trial") # the last day of the trial
    end
    travel_to(Date.current.in_time_zone + (Business::TRIAL_DAYS + 1).days + 6.hours) do
      run_job
      expect(stored).to have_attributes(status: "read_only", read_only_at: be_present)
      expect(sub.status).to eq("read_only")
      expect(notices("account_read_only")).to eq([ "Account is read-only (trial ended)" ])
    end
  end

  # The first run after the job is switched on: this trial ran out while nothing was running, so nobody was reminded.
  it "warns a trial that ended without any reminder and waits a week before read-only" do
    biz.update!(trial_ends_on: Date.current - 20)
    deadline = Date.current + Billing::Lifecycle::NOTICE_DAYS
    run_job
    expect(stored.status).to eq("trial")
    expect(notices("trial_reminder")).to eq([ "Trial ended: choose a plan by #{deadline.strftime('%-d %b %Y')}" ])
    expect(messages("trial_reminder").map { |m| m.variables["text"] }).to eq([ "Lahore Tikka: your EasAlpha trial ended on #{(Date.current - 20).strftime('%-d %b %Y')}. Choose a plan by #{deadline.strftime('%-d %b %Y')} to keep taking orders. After that day the account is read-only until a plan is paid." ])
    run_job
    expect(messages("trial_reminder").size).to eq(1) # said once

    travel_to(deadline.in_time_zone + 6.hours) do
      run_job
      expect(stored.status).to eq("trial") # the last day of the notice
    end
    travel_to((deadline + 1).in_time_zone + 6.hours) do
      run_job
      expect(stored.status).to eq("read_only")
    end
  end

  it "gives a trial first reminded on its last day a week from that reminder" do
    biz.update!(trial_ends_on: Date.current + 1)
    run_job
    expect(notices("trial_reminder")).to eq([ "Trial ends tomorrow" ])
    travel_to((Date.current + 5).in_time_zone + 6.hours) do
      run_job
      expect(stored.status).to eq("trial")
    end
    travel_to((Date.current + 8).in_time_zone + 6.hours) do
      run_job
      expect(stored.status).to eq("read_only")
    end
  end

  # The super panel can move a trial's end. The reminders sent for the old date do not stand for the new one.
  it "reminds again for the new date after a trial is moved later, and does not end it unannounced" do
    biz.update!(trial_ends_on: Date.current + 1)
    run_job
    expect(notices("trial_reminder")).to eq([ "Trial ends tomorrow" ])
    biz.update!(trial_ends_on: Date.current + 30)
    run_job
    expect(notices("trial_reminder").size).to eq(1) # a month to go: nothing to say yet
    travel_to((Date.current + 27).in_time_zone + 6.hours) do
      run_job
      expect(notices("trial_reminder")).to eq([ "Trial ends tomorrow", "Trial ends in 3 days" ])
    end
    travel_to((Date.current + 31).in_time_zone + 6.hours) do
      run_job
      expect(stored.status).to eq("trial") # first told on day 27: a week from then
    end
    travel_to((Date.current + 35).in_time_zone + 6.hours) do
      run_job
      expect(stored.status).to eq("read_only")
    end
  end

  it "does not touch a trial that was paid" do
    pay!
    biz.update_columns(trial_ends_on: Date.current - 20)
    run_job
    expect(stored.status).to eq("active")
    expect(messages("trial_reminder")).to be_empty
  end

  it "issues the renewal invoice when a paid period has ended, then grace, then read-only" do
    pay!("pro", "monthly")
    within(biz) { Subscription.order(created_at: :desc).first.update!(current_period_end: 7.days.ago) }

    run_job # the first run: an invoice, nothing else
    renewal = within(biz) { Invoice.unpaid.sole }
    expect(renewal).to have_attributes(amount_minor: 3_649_00, due_on: Date.current + 7, subscription_id: sub.id)
    expect(renewal.lines.first).to include("plan_code" => "pro", "cycle" => "monthly")
    expect(stored.status).to eq("active")

    travel_to((Date.current + 1).in_time_zone + 6.hours) do
      run_job # the next day: no second invoice, the first is overdue
      expect(within(biz) { Invoice.unpaid.count }).to eq(1)
      expect(stored.status).to eq("grace")
      expect(sub).to have_attributes(status: "grace", grace_ends_on: Date.current + Billing::Lifecycle::GRACE_DAYS)
      expect(messages("invoice_due").last.variables).to include("number" => renewal.number, "amount" => 3649)
    end
    travel_to((Date.current + 8).in_time_zone + 6.hours) do
      run_job
      expect(stored.status).to eq("grace") # the last day of grace
    end
    travel_to((Date.current + 9).in_time_zone + 6.hours) do
      run_job
      expect(stored.status).to eq("read_only")
      expect(notices("account_read_only")).to eq([ "Account is read-only (payment overdue)" ])
    end
  end

  it "names the subscription's own unpaid invoice in the overdue message" do
    pay!("pro", "monthly")
    due = within(biz) do
      s = Subscription.order(created_at: :desc).first
      s.update!(current_period_end: 2.days.ago)
      # many paid invoices beside the one that is due: "the last invoice by id" was any of them
      8.times { Invoice.create!(business: biz, subscription: s, amount_minor: 1_00, currency: "PKR", due_on: Date.current, status: "void", period_label: "old") }
      Billing::Issuer.issue_period!(biz, s)
    end
    travel 1.day do # an invoice is overdue from the day after it was issued
      run_job
      expect(stored.status).to eq("grace")
      expect(messages("invoice_due").last.variables).to include("number" => due.number, "amount" => 3649)
    end
  end

  it "goes on to the next business when one fails, and reports the failure" do
    other = signup_business(name: "Second Grill").business
    [ biz, other ].each { |b| b.update!(trial_ends_on: Date.current - 3, trial_reminder_7_at: 10.days.ago) } # reminded a week before the end
    first = [ biz, other ].min_by(&:id) # find_each reads in id order
    last = [ biz, other ].max_by(&:id)
    allow(Billing::Lifecycle).to receive(:run_for).and_wrap_original do |original, business, **options|
      raise ActiveRecord::RecordInvalid.new(business) if business.id == first.id
      original.call(business, **options)
    end
    expect(Rails.logger).to receive(:error).with(/billing lifecycle.*#{first.id}.*RecordInvalid/)
    expect { run_job }.not_to raise_error
    expect(Business.find(first.id).status).to eq("trial")
    expect(Business.find(last.id).status).to eq("read_only")
  end

  # The super panel's button runs every business; what it is told about a failure is in billing_lifecycle_check_spec.rb.
  it "raises when the one business it was asked to run fails" do
    allow(Billing::Lifecycle).to receive(:run_for).and_raise(ActiveRecord::RecordInvalid.new(biz))
    expect { run_job(biz.id) }.to raise_error(ActiveRecord::RecordInvalid)
  end

  it "saves a business's step whole or not at all" do
    pay!("pro", "monthly")
    within(biz) do
      s = Subscription.order(created_at: :desc).first
      s.update!(current_period_end: 2.days.ago)
      Billing::Issuer.issue_period!(biz, s)
    end
    # the business is moved to grace, then its subscription cannot be saved
    allow_any_instance_of(Subscription).to receive(:update!).and_raise(ActiveRecord::StatementInvalid.new("the subscription could not be saved"))
    travel 1.day do # an invoice is overdue from the day after it was issued
      expect { run_job(biz.id) }.to raise_error(ActiveRecord::StatementInvalid)
      expect(stored.status).to eq("active") # not left in grace with the subscription still active
      expect(sub).to have_attributes(status: "active", grace_ends_on: nil)
      expect(notices("invoice_due")).not_to include("Payment overdue") # and no message about a grace that did not begin
    end
  end
end
