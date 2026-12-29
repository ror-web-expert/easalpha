require "rails_helper"

# 29 Dec 2026 review: an invitation by email was never delivered on the live server. The mail job was handed the
# StaffInvitation itself; the job worker has no business set, so Row-Level Security hid the row from it and the job
# died loading its argument (and with the policies off, the mailer read the role with no business and raised). The
# panel had already answered "invited". The mail now carries plain values, as the code mail always did.
RSpec.describe "The staff invitation mail, in the job worker", type: :request do
  let!(:owner) { signup_business(name: "Second Cafe") }
  let(:biz) { owner.business }
  let(:invitation) do
    within(biz) do
      StaffInvitation.invite!(role: Role.find_by!(system_key: "accountant"), name: "Nida", phone: nil, email: "nida@example.com", staff_type: "admin",
                              cashier_role: nil, all_branches: true, branch_ids: [], by: owner)
    end
  end
  let(:mail_jobs) { enqueued_jobs.select { |j| j["job_class"] == "ActionMailer::MailDeliveryJob" } }

  before do
    clear_enqueued_jobs # the welcome mail of the sign-up
    ActionMailer::Base.deliveries.clear
  end

  def expect_invitation_mail!
    mail = ActionMailer::Base.deliveries.last
    expect(mail.to).to eq([ "nida@example.com" ])
    expect(mail.subject).to eq("Second Cafe invited you to EasAlpha")
    expect(mail.text_part.body.to_s).to include("Hello Nida", "Second Cafe invited you", "as Accountant", "/invite/#{invitation.token}", "14 days")
    expect(mail.html_part.body.to_s).to include("Hello Nida", "Accountant", "/invite/#{invitation.token}")
  end

  it "is delivered by production's job worker: the policies on, no business set" do
    invitation
    expect(mail_jobs.size).to eq(1)
    as_app_role do
      expect(StaffInvitation.unscoped.where(id: invitation.id).count).to eq(0) # what the worker sees by itself
      perform_enqueued_jobs(only: ActionMailer::MailDeliveryJob)
    end
    expect(ActionMailer::Base.deliveries.size).to eq(1)
    expect_invitation_mail!
  end

  it "is delivered when the policies do not bind but a query with no business is refused, as production refuses it" do
    invitation
    Tenancy::Context.default_allow_unscoped = false
    Current.reset
    perform_enqueued_jobs(only: ActionMailer::MailDeliveryJob)
    expect(ActionMailer::Base.deliveries.size).to eq(1)
  ensure
    Tenancy::Context.default_allow_unscoped = nil
    Current.allow_unscoped = true
  end

  it "is delivered again by Resend" do
    id = invitation.id
    clear_enqueued_jobs
    post "/api/v1/staff/invitations/#{id}/resend", headers: auth_headers(owner)
    expect(response).to have_http_status(:ok), response.body
    expect(mail_jobs.size).to eq(1)
    as_app_role { perform_enqueued_jobs(only: ActionMailer::MailDeliveryJob) }
    expect(ActionMailer::Base.deliveries.size).to eq(1)
    expect_invitation_mail!
  end
end
