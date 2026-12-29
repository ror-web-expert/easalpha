module Billing
  # Trial reminders, trial end, grace and read-only. Runs daily per business. Plans and prices live in the database.
  module Lifecycle
    module_function

    # Reminders by days left, so they fit a trial of any length (a 40-day trial never reached the old day 60, 80 and 88).
    REMINDER_DAYS_LEFT = { 7 => :trial_reminder_7_at, 3 => :trial_reminder_3_at, 1 => :trial_reminder_1_at }.freeze
    GRACE_DAYS = 7
    # A trial is never made read-only sooner than this many days after its owner was first told it is ending. Run every
    # day, the first reminder goes out 7 days before the end, so this changes nothing. It matters on the first run after
    # days without one (29 Dec 2026 review: the job was in no schedule, so on the live server it had never run): a trial
    # that ran out meanwhile was made read-only on the spot, with no message before it, possibly in the middle of service.
    NOTICE_DAYS = 7
    # How long the last message about a trial's end counts as a warning. 29 Dec 2026 check: a trial reminded once (the
    # button pressed a week before its end) and then left for a month was made read-only by the next run on the
    # strength of that one message, 35 days old. Older than this, the owner is told again and has NOTICE_DAYS anew.
    WARNING_STANDS_DAYS = 14
    # A payment the owner reported holds read-only off through this many days after the day it was reported: the time
    # EasAlpha has to find the money and confirm the invoice. 29 Dec 2026 check: reported at 21:00 on the last day,
    # the business was read-only at the next morning's run and its till refused orders until somebody confirmed.
    REPORTED_HOLD_DAYS = 3
    DATA_RETENTION_DAYS = 60

    def run_for(business, today: Date.current)
      Tenancy::Context.with(business) do
        # One business's step is saved whole or not at all: a failure half way left a business in grace with its
        # subscription still active. (Whatsapp::Sender hands its job to the queue after the commit.) Each step writes
        # its messages first and the business's own rows last: a message asks the WhatsApp gateway whether it can
        # send, which can take seconds, and no row of the business is locked while it waits.
        ActiveRecord::Base.transaction do
          case business.status
          when "trial" then trial_step(business, today)
          when "active" then active_step(business, today)
          when "grace" then grace_step(business, today)
          when "read_only" then read_only_step(business, today)
          end
        end
      end
    end

    def trial_step(business, today)
      return unless business.trial_ends_on
      days_left = (business.trial_ends_on - today).to_i
      return trial_ended(business, today) if days_left.negative?
      due = REMINDER_DAYS_LEFT.select { |left, column| days_left <= left && !reminded_at(business, left, column) }
      return if due.empty?
      # One message even when the job missed a day and two reminders fall due together.
      title = { 0 => "Trial ends today", 1 => "Trial ends tomorrow" }.fetch(days_left, "Trial ends in #{days_left} days")
      notify_owners(business, "trial_reminder", { business_name: business.name, days: days_left, ends_on: business.trial_ends_on.to_s }, title: title, link: "/settings/billing")
      due.each_value { |column| business.update_column(column, Time.current) }
    end

    # After its last day a trial with no paid plan is read-only, NOTICE_DAYS after its first reminder at the earliest.
    # A trial that ended with no reminder at all (nothing ran while it ran out), or whose last reminder is too old to
    # count (WARNING_STANDS_DAYS), is told now, with the day it has until.
    def trial_ended(business, today)
      return if paid_subscription?(business)
      sent = REMINDER_DAYS_LEFT.filter_map { |left, column| reminded_at(business, left, column) }
      if sent.any? && today <= sent.max.to_date + WARNING_STANDS_DAYS
        make_read_only!(business, reason: "trial ended") if today > sent.min.to_date + NOTICE_DAYS && !payment_reported?(today)
        return
      end
      ended, by = [ business.trial_ends_on, today + NOTICE_DAYS ].map { |d| d.strftime("%-d %b %Y") }
      text = "#{business.name}: your EasAlpha trial ended on #{ended}. Choose a plan by #{by} to keep taking orders. After that day the account is read-only until a plan is paid."
      notify_owners(business, "trial_reminder", { business_name: business.name, days: 0, ends_on: business.trial_ends_on.to_s, text: text }, title: "Trial ended: choose a plan by #{by}", link: "/settings/billing")
      REMINDER_DAYS_LEFT.each_value { |column| business.update_column(column, Time.current) }
    end

    # When a reminder went out for the trial end the business has now. One sent for an earlier end date does not count:
    # after a trial is moved later (the super panel can), its reminders go out again for the new date, and the new end
    # does not arrive unannounced.
    def reminded_at(business, left, column)
      at = business.public_send(column)
      at if at && at.to_date >= business.trial_ends_on - left
    end

    def active_step(business, today)
      sub = business.subscriptions.order(created_at: :desc).first
      return unless sub && sub.current_period_end && sub.current_period_end.to_date < today
      # The subscription's own newest unpaid invoice for this renewal. (Invoice.unpaid.last named whichever invoice had
      # the highest id, and ids are random: the overdue message could carry another invoice's number and amount.)
      due = Invoice.unpaid.where(subscription_id: sub.id).order(:created_at).to_a.reverse.find { |invoice| renewal?(invoice, business, sub) }
      unless due
        # 29 Dec 2026 check: what is left open here is a choice of another plan made while the period still ran and
        # never paid (a paying business keeps its plan until the new one is paid). It was taken as the overdue
        # renewal: grace began for a plan the business is not on, and no invoice for its own plan was ever issued.
        # Past its due date such a choice is cancelled; one the owner may still be paying stays open beside the
        # renewal invoice (confirming either cancels the other).
        Invoice.where(subscription_id: sub.id, status: "open").where(due_on: ...today).find_each { |invoice| invoice.update!(status: "void") }
        return Issuer.issue_period!(business, sub)
      end
      # An invoice issued today is overdue from tomorrow. 29 Dec 2026 check: a second run on the day the renewal
      # invoice went out (the button pressed twice, or the button and a schedule) began grace minutes after it.
      return if due.created_at.to_date >= today
      notify_owners(business, "invoice_due", { business_name: business.name, number: due.number, amount: due.amount_minor / 100, due_on: (today + GRACE_DAYS).to_s }, title: "Payment overdue", link: "/settings/billing")
      business.update!(status: "grace")
      sub.update!(status: "grace", grace_ends_on: today + GRACE_DAYS)
    end

    # Whether an unpaid invoice is the one to pay for the period that has ended: one the owner reported as paid, one
    # issued since the period ended (the renewal invoice, or the plan the owner chose in its place), or one that sells
    # what the subscription is on. An invoice from before 29 Dec 2026 names no plan and stands for the subscription's.
    def renewal?(invoice, business, sub)
      return true if invoice.status == "reported" || invoice.created_at >= sub.current_period_end
      sold = Issuer.sold_by(invoice, business)
      sold[:plan].id == sub.plan_id && sold[:cycle] == sub.billing_cycle && sold[:tills].to_i == sub.tills.to_i
    end

    # A renewal the payment provider could not collect (Paddle reports the subscription past_due): grace starts, once,
    # however often the provider says it again. The provider writes to the payer itself; here only the notice in the
    # app. The payment arriving after all makes the business active again (activate!).
    def payment_failed!(business, today: Date.current)
      return unless business.status == "active"
      sub = business.subscriptions.order(created_at: :desc).first or return
      by = (today + GRACE_DAYS).strftime("%-d %b %Y")
      ActiveRecord::Base.transaction do
        business.update!(status: "grace")
        sub.update!(status: "grace", grace_ends_on: today + GRACE_DAYS)
        Notification.create!(kind: "invoice_due", title: "Payment failed", link: "/settings/billing",
                             body: "The card payment for your plan did not go through. Update the card by #{by} to keep taking orders. After that day the account is read-only until the plan is paid.")
      end
    end

    def grace_step(business, today)
      sub = business.subscriptions.order(created_at: :desc).first
      return unless sub&.grace_ends_on && today > sub.grace_ends_on
      return if payment_reported?(today)
      make_read_only!(business, reason: "payment overdue")
    end

    # Whether the business reported a payment in the last REPORTED_HOLD_DAYS that EasAlpha has not confirmed yet.
    def payment_reported?(today)
      Invoice.where(status: "reported", reported_at: (today - REPORTED_HOLD_DAYS).in_time_zone..).exists?
    end

    def read_only_step(business, today)
      return unless business.read_only_at && today > business.read_only_at.to_date + DATA_RETENTION_DAYS
      Notification.create!(kind: "data_deletion_warning", title: "Data will be deleted", body: "Your account has been read-only for #{DATA_RETENTION_DAYS} days. Renew now or export your data; deletion follows a final warning.", link: "/settings/billing") unless Notification.exists?(kind: "data_deletion_warning")
    end

    def make_read_only!(business, reason:)
      notify_owners(business, "account_read_only", { business_name: business.name }, title: "Account is read-only (#{reason})", link: "/settings/billing")
      business.update!(status: "read_only", read_only_at: Time.current)
      business.subscriptions.order(created_at: :desc).first&.update!(status: "read_only")
      AuditLog.record(action: "settings_change", record: business, after: { status: "read_only", reason: reason }, business: business)
    end

    def activate!(business, plan:, cycle:, tills: 1)
      sub = business.subscriptions.order(created_at: :desc).first || Subscription.new(business: business)
      # 29 Dec 2026 review: a payment confirmed before the paid period had ended started the new period that day, so
      # the days already paid for were gone (renewing a week early cost a week). The plan a business is on, paid again
      # while its period still runs, is added to the end of that period. A change of plan in mid-period still starts a
      # full period today: what the unused days are worth then is the owner's decision, not made yet.
      running = sub.persisted? && sub.status == "active" && business.status == "active" && sub.plan_id == plan.id && sub.current_period_end&.future?
      period_start = running ? sub.current_period_start || Time.current : Time.current
      period_end = (running ? sub.current_period_end : Time.current) + (cycle == "yearly" ? 12.months : 1.month)
      period_end += 1.month if business.trial? && cycle == "yearly" && business.trial_ends_on && Date.current <= business.trial_ends_on
      sub.assign_attributes(plan: plan, billing_cycle: cycle, status: "active", current_period_start: period_start, current_period_end: period_end, grace_ends_on: nil, tills: tills)
      sub.save!
      business.update!(status: "active", plan: plan, read_only_at: nil)
      AuditLog.record(action: "settings_change", record: business, after: { status: "active", plan: plan.code, cycle: cycle }, business: business)
      sub
    end

    def paid_subscription?(business)
      business.subscriptions.where(status: "active").where("current_period_end >= ?", Time.current).exists?
    end

    def notify_owners(business, template, variables, title:, link:)
      Notification.create!(kind: template, title: title, body: variables[:summary] || variables[:text] || title, link: link)
      Membership.active.joins(:role).where(roles: { system_key: "owner" }).includes(:user).each do |m|
        Whatsapp::Sender.deliver(phone: m.user.phone, template: template, variables: variables, counted: false) if m.user.phone.present?
      end
    end

    def usage(business)
      plan = business.plan
      month = Time.current.beginning_of_month
      { plan: plan && { code: plan.code, name: plan.name, limits: plan.limits, features: plan.features },
        staff: { used: Membership.active.count, limit: plan&.limits&.dig("staff") }, tills: { used: Device.active.where(kind: %w[till tablet]).count, limit: plan&.limits&.dig("tills") },
        branches: { used: Branch.active.count, limit: plan&.limits&.dig("branches") },
        whatsapp_utility: { used: WhatsappMessage.where(business_id: business.id, counted_against_plan: true).where("created_at >= ?", month).count, limit: plan&.limits&.dig("whatsapp_utility_messages"), credits: business.whatsapp_credits } }
    end
  end
end
