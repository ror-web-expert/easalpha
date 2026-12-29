# The billing lifecycle for every business, or for one (the super panel's button): trial reminders, trial end, the
# renewal invoice, grace and read-only (Billing::Lifecycle). 29 Dec 2026: it is in no schedule (config/recurring.yml);
# switching it on is the owner's decision, because the first run acts on every trial and paid period that ran out
# while nothing was running.
class BillingLifecycleJob < ApplicationJob
  queue_as :default

  # Returns the businesses whose step failed, each with its id, name and the cause: an empty list when all ran.
  # 29 Dec 2026 check: the super panel's button runs every business, where a failure is only logged, so it answered
  # as if all had worked while some were not reminded, invoiced or moved.
  def perform(business_id = nil)
    # One business asked for by name: a failure is the caller's to see. (One that no longer exists: nothing to do.)
    if business_id
      Business.where(id: business_id).find_each { |business| Billing::Lifecycle.run_for(business) }
      return []
    end
    # Every business: one that fails is reported and the rest still run (the first failure used to end the run, so
    # every business after it in the list was skipped that day).
    failed = []
    Business.where.not(status: "deleted").find_each do |business|
      Billing::Lifecycle.run_for(business)
    rescue StandardError => e
      Rails.logger.error("[billing lifecycle] #{business.id}: #{e.class} #{e.message}")
      Sentry.capture_exception(e) if defined?(Sentry)
      failed << { id: business.id, name: business.name, error: "#{e.class}: #{e.message}".truncate(200) }
    end
    failed
  end
end
