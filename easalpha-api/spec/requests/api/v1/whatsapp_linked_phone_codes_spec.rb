require "rails_helper"

# 2 Dec 2026: production has a phone linked by QR code and no Meta Cloud API. Every invitation and login code was stored
# as "logged" and never sent, and the invitation message carried no link to accept.
RSpec.describe "Codes and invitations through the linked phone", type: :request do
  let!(:owner) { signup_business(name: "Linked Grill") }
  let(:biz) { owner.business }
  let(:headers) { auth_headers(owner) }
  let(:cashier) { within(biz) { Role.find_by!(system_key: "cashier") } }
  let(:phone) { "+923331239999" }

  before do
    allow(Whatsapp::Provider).to receive(:cloud?).and_return(false)
    allow(Whatsapp::Gateway).to receive(:configured?).and_return(true)
    allow(Whatsapp::Gateway).to receive(:status).and_return({ status: "connected", qr: nil, phone: "+923000000000" })
    allow(Whatsapp::Gateway).to receive(:send_text!).and_return("wamid.1")
  end

  def invite!
    create(:user, phone: phone, email: "someone@example.com", password: "someone-pass") # unproven phone: an invitation
    api_post "/api/v1/staff", { name: "Ali", phone: phone, role_id: cashier.id }, headers: headers
    expect(response).to have_http_status(:accepted)
    StaffInvitation.unscoped.find(json[:invitation][:id])
  end

  it "sends the invitation with its link, and the code to accept it, through the business's linked phone" do
    inv = nil
    perform_enqueued_jobs { inv = invite! }
    expect(Whatsapp::Gateway).to have_received(:send_text!).with(anything, to: phone, text: a_string_including(inv.url, "Linked Grill", "Cashier"))

    perform_enqueued_jobs { api_post "/api/v1/invitations/#{inv.token}/code", {} }
    expect(response).to have_http_status(:ok)
    code_msg = WhatsappMessage.where(to_phone: phone, template_name: "login_otp").last
    expect(code_msg).to have_attributes(business_id: biz.id, status: "sent", counted_against_plan: false)
    expect(Whatsapp::Gateway).to have_received(:send_text!).with(anything, to: phone, text: a_string_including(json[:dev_code]))
  end

  it "sends a login code through the linked phone of the business the phone's holder works for" do
    within(biz) { Membership.create!(user: create(:user, phone: phone, email: nil, password: nil), role: cashier, status: "active", all_branches: true) }
    perform_enqueued_jobs { api_post "/api/v1/auth/otp/request", { phone: phone, purpose: "login" } }
    expect(WhatsappMessage.where(to_phone: phone, template_name: "login_otp").last).to have_attributes(business_id: biz.id, status: "sent")
  end

  it "still only stores the code when no linked phone can carry it" do
    allow(Whatsapp::Gateway).to receive(:status).and_return({ status: "disconnected", qr: nil, phone: nil })
    api_post "/api/v1/auth/otp/request", { phone: "+923331230000", purpose: "signup" }
    expect(WhatsappMessage.where(to_phone: "+923331230000").last).to have_attributes(business_id: nil, status: "logged")
  end
end
