# Mail about a person's own EasAlpha login: a six-digit code (a forgotten password, confirming an email, accepting an
# invitation) and an invitation to join a business. Plain text first, for mail clients that show nothing else.
class AccountMailer < ApplicationMailer
  SUBJECTS = {
    "reset_password" => "Your EasAlpha password reset code",
    "verify_email" => "Confirm your email for EasAlpha",
    "invite" => "Your code to join on EasAlpha"
  }.freeze

  def code(email:, code:, purpose:, name: nil)
    @code = code
    @name = name
    @purpose = purpose
    @minutes = EmailCode::TTL.in_minutes.to_i
    @site = ENV.fetch("PUBLIC_URL", "https://easalpha.com")
    mail(to: email, subject: SUBJECTS.fetch(purpose))
  end

  # Plain values, never the invitation itself: the mail is built in the job worker, which has no business set, so it
  # can load neither the invitation nor its role (29 Dec 2026 review: no invitation mail was ever delivered on the
  # live server). StaffInvitation#deliver! reads them while the business is set.
  def invitation(email:, name:, business_name:, role_name:, url:)
    @name = name
    @business_name = business_name
    @role = role_name
    @url = url
    @days = StaffInvitation::TTL.in_days.to_i
    mail(to: email, subject: "#{business_name} invited you to EasAlpha")
  end
end
