# Sends one scheduled report. Runs inside the schedule's business.
class ReportScheduleJob < ApplicationJob
  queue_as :messages

  def perform(schedule_id)
    # The schedule's business is read with no business set, then the report runs inside it. The job worker has no
    # business of its own, and Row-Level Security hides every schedule from it there: ReportSchedule.unscoped only
    # drops Active Record's scope, not the policy, so on production the job found nothing and no scheduled report
    # would ever have been sent (found 29 Dec 2026, before any business had made a schedule).
    business_id = Tenancy::Context.unscoped { ReportSchedule.unscoped.where(id: schedule_id).pick(:business_id) } or return
    within_business(business_id) do
      s = ReportSchedule.find(schedule_id)
      begin
        Reports::Scheduled.deliver!(s)
        s.mark_run!
      rescue StandardError => e
        s.mark_run!(error: "#{e.class}: #{e.message}")
        raise
      end
    end
  end
end
