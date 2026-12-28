require "rails_helper"

# The job worker runs as the easalpha_app role with no business set, where Row-Level Security hides every schedule.
# Before 29 Dec 2026 the job looked its schedule up there, found nothing and returned: no scheduled report could be
# sent on production, while the specs (the database owner, which ignores the policies) passed.
RSpec.describe ReportScheduleJob, type: :request do
  let!(:owner) { signup_business(name: "Karachi Grill") }
  let(:headers) { auth_headers(owner) }

  def schedule!
    api_post "/api/v1/report_schedules", { name: "Daily sales", kind: "sales", cadence: "daily", hour: 9, channel: "whatsapp", recipients: [ "0300 1234567" ] }, headers: headers
    expect(response).to have_http_status(:created)
    json[:id]
  end

  def stored(id) = Tenancy::Context.unscoped { ReportSchedule.unscoped.find(id) }

  it "runs the schedule as the job worker sees the database: the app role, no business set" do
    id = schedule!
    expect(stored(id).last_run_at).to be_nil
    as_app_role { described_class.perform_now(id) }
    expect(stored(id)).to have_attributes(last_run_at: be_present, last_error: nil)
    expect(stored(id).next_run_at).to be > Time.current
  end

  it "is picked up by the sweep under the same conditions" do
    id = schedule!
    Tenancy::Context.unscoped { ReportSchedule.unscoped.where(id: id).update_all(next_run_at: 1.minute.ago) }
    expect { as_app_role { ReportScheduleSweepJob.perform_now } }.to have_enqueued_job(described_class).with(id)
  end

  it "does nothing for a schedule that no longer exists" do
    expect { as_app_role { described_class.perform_now(SecureRandom.uuid) } }.not_to raise_error
  end
end
