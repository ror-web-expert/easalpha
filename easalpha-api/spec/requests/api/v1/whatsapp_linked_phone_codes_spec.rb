require "rails_helper"

# Who carries what. A business's linked phone sends that business's own messages: an invitation, a receipt, a bill.
# A code (to sign in, to accept an invitation) proves who holds a phone, so only EasAlpha's own sender carries it.
#
# 2 Dec 2026: production had a phone linked by QR code and no Meta Cloud API; every invitation and login code was stored
# as "logged" and never sent, so codes were sent through the linked phone of a business the number belonged to.
# 29 Dec 2026: that let a business read the code. It added someone's number as staff, asked for a login code for it,
# read the code in its own WhatsApp and signed in as that person, into their other businesses too.
RSpec.describe "Codes and invitations through linked phones", type: :request do
  let!(:owner) { signup_business(name: "Linked Grill") }
  let(:biz) { owner.business }
  let(:headers) { auth_headers(owner) }
  let(:cashier) { within(biz) { Role.find_by!(system_key: "cashier") } }
  let(:phone) { "+923331239999" }
  let(:connected) { { status: "connected", qr: nil, phone: "+923000000000", linked: true } }
  let(:phones) { {} } # session (a business's id, or "platform") => what the gateway says of it
  let(:sent) { [] }

  before do
    WhatsappTemplate.seed_defaults!
    allow(Whatsapp::Provider).to receive(:cloud?).and_return(false)
    allow(Whatsapp::Gateway).to receive(:configured?).and_return(true)
    allow(Whatsapp::Gateway).to receive(:status) { |who| phones.fetch(who.is_a?(String) ? who : who.id, { status: "disconnected", linked: false }) }
    allow(Whatsapp::Gateway).to receive(:send_text!) { |who, to:, text:, **| sent << [ who.is_a?(String) ? who : who.name, to, text ]; "wamid.#{sent.size}" }
  end

  def invite!
    create(:user, phone: phone, email: "someone@example.com", password: "someone-pass") # unproven phone: an invitation
    api_post "/api/v1/staff", { name: "Ali", phone: phone, role_id: cashier.id }, headers: headers
    expect(response).to have_http_status(:accepted)
    StaffInvitation.unscoped.find(json[:invitation][:id])
  end

  it "sends the invitation through the business's linked phone, and the code to accept it through EasAlpha's own" do
    phones.merge!(biz.id => connected, "platform" => connected)
    inv = nil
    perform_enqueued_jobs { inv = invite! }
    expect(sent).to contain_exactly([ "Linked Grill", phone, a_string_including(inv.url, "Linked Grill", "Cashier") ])

    sent.clear
    perform_enqueued_jobs { api_post "/api/v1/invitations/#{inv.token}/code", {} }
    expect(response).to have_http_status(:ok)
    expect(WhatsappMessage.where(to_phone: phone, template_name: "login_otp").last).to have_attributes(business_id: nil, status: "sent", counted_against_plan: false)
    expect(sent).to contain_exactly([ "platform", phone, a_string_including(json[:dev_code]) ])
  end

  it "sends a login code through EasAlpha's own phone, not the phone of the business its holder works for" do
    phones.merge!(biz.id => connected, "platform" => connected)
    within(biz) { Membership.create!(user: create(:user, phone: phone, email: nil, password: nil), role: cashier, status: "active", all_branches: true) }
    perform_enqueued_jobs { api_post "/api/v1/auth/otp/request", { phone: phone, purpose: "login" } }
    expect(WhatsappMessage.where(to_phone: phone, template_name: "login_otp").last).to have_attributes(business_id: nil, status: "sent")
    expect(sent).to contain_exactly([ "platform", phone, a_string_including(json[:dev_code]) ])
  end

  it "never lets a business that adds someone's number as staff carry that person's login code" do
    victim_owner = signup_business(name: "Victim Cafe")
    victim = create(:user, phone: phone, email: nil, password: nil, phone_verified_at: Time.current)
    within(victim_owner.business) { Membership.create!(user: victim, role: Role.find_by!(system_key: "manager"), status: "active", all_branches: true) }
    phones[biz.id] = connected # the business doing the adding has a linked phone; nobody else has one

    perform_enqueued_jobs { api_post "/api/v1/staff", { name: "X", phone: phone, role_id: cashier.id }, headers: headers }
    expect(response).to have_http_status(:created) # a proven number is linked at once: that much is as before
    sent.clear

    perform_enqueued_jobs { api_post "/api/v1/auth/otp/request", { phone: phone, purpose: "login" } }
    code = json[:dev_code]
    expect(sent).to be_empty # the code left through no phone at all
    expect(WhatsappMessage.where(to_phone: phone, template_name: "login_otp").last).to have_attributes(business_id: nil, status: "logged")
    expect(WhatsappMessage.where(business_id: biz.id).pluck(:variables).to_s).not_to include(code)

    phones["platform"] = connected # and with EasAlpha's own phone linked it leaves through that one only
    perform_enqueued_jobs { api_post "/api/v1/auth/otp/request", { phone: phone, purpose: "login" } }
    expect(sent.map(&:first)).to eq([ "platform" ])
  end

  it "only stores the code when EasAlpha has no sender of its own" do
    phones[biz.id] = connected
    api_post "/api/v1/auth/otp/request", { phone: "+923331230000", purpose: "signup" }
    expect(WhatsappMessage.where(to_phone: "+923331230000").last).to have_attributes(business_id: nil, status: "logged")
  end

  describe "in production" do
    before { allow(Rails.env).to receive(:production?).and_return(true) }

    it "says codes are not available when EasAlpha has no sender, the same for a number with an account and without" do
      within(biz) { Membership.create!(user: create(:user, phone: phone, email: nil, password: nil), role: cashier, status: "active", all_branches: true) }
      phones[biz.id] = connected
      answers = [ phone, "+923331230000" ].map do |number|
        api_post "/api/v1/auth/otp/request", { phone: number, purpose: "login" }
        [ response.status, json.dig(:error, :code), json.dig(:error, :message) ]
      end
      expect(answers.uniq).to eq([ [ 409, "otp.unavailable", "Codes by WhatsApp are not available right now. Sign in with your email and password, or ask EasAlpha support." ] ])
      expect(OtpCode.where(phone: phone).count).to eq(0)

      inv = invite_other!
      api_post "/api/v1/invitations/#{inv.token}/code", {}
      expect([ response.status, json.dig(:error, :message) ]).to eq([ 409, "Codes by WhatsApp are not available right now. Ask Linked Grill to invite you by email, or ask EasAlpha support." ])
    end

    it "sends the code, and does not show it in the answer, once EasAlpha's own phone is linked" do
      phones["platform"] = connected
      perform_enqueued_jobs { api_post "/api/v1/auth/otp/request", { phone: "+923331230000", purpose: "signup" } }
      expect(response).to have_http_status(:ok)
      expect(json).not_to have_key(:dev_code)
      expect(sent.map(&:first)).to eq([ "platform" ])
    end

    def invite_other!
      create(:user, phone: "+923331238888", email: "other@example.com", password: "someone-pass")
      api_post "/api/v1/staff", { name: "Omar", phone: "+923331238888", role_id: cashier.id }, headers: headers
      StaffInvitation.unscoped.find(json[:invitation][:id])
    end
  end
end
