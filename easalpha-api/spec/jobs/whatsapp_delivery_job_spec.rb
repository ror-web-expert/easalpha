require "rails_helper"

# 29 Dec 2026: on production no WhatsApp message had ever been sent. The job worker has no business of its own, and
# Row-Level Security hid every message from it, so the job found nothing, did nothing and each message stayed "queued".
RSpec.describe WhatsappDeliveryJob do
  let!(:owner) { signup_business(name: "Queue Grill") }
  let(:biz) { owner.business }
  let(:phone) { "+923001234567" }
  let(:calls) { [] }
  let(:keys) { [] }

  before do
    WhatsappTemplate.seed_defaults!
    allow(Whatsapp::Provider).to receive(:cloud?).and_return(false)
    allow(Whatsapp::Gateway).to receive(:configured?).and_return(true)
    allow(Whatsapp::Gateway).to receive(:status).and_return({ status: "connected", linked: true })
    allow(Whatsapp::Gateway).to receive(:send_text!) { |sender, to:, text:, key: nil| calls << [ sender.is_a?(String) ? sender : sender.name, to, text ]; keys << key; "wamid.#{calls.size}" }
  end

  def receipt(**attrs) = within(biz) { Whatsapp::Sender.deliver(phone: phone, template: "digital_receipt", variables: { text: "Your receipt" }, **attrs) }

  it "reads its message and sends it as production's job worker: the policies on, no business set" do
    msg = receipt
    expect(msg.status).to eq("queued")
    as_app_role do
      expect(WhatsappMessage.where(id: msg.id).count).to eq(0) # what the worker sees by itself
      described_class.perform_now(msg.id)
    end
    expect(msg.reload).to have_attributes(status: "sent", provider_message_id: "wamid.1", error: nil)
    expect(calls).to eq([ [ "Queue Grill", phone, "Your receipt" ] ])
    expect(keys).to eq([ msg.id ]) # the gateway sends one message for one key, however often it is asked
  end

  it "sends a code through EasAlpha's own phone, in English, also as production's job worker" do
    msg = Whatsapp::Sender.send_otp(phone: phone, code: "246810")
    expect(msg).to have_attributes(business_id: nil, status: "queued", kind: "authentication")
    as_app_role { described_class.perform_now(msg.id) }
    expect(msg.reload.status).to eq("sent")
    expect(calls).to eq([ [ "platform", phone, "Your EasAlpha code is 246810. It expires in 10 minutes." ] ])
  end

  it "stores the message of a code asked for while a business is signed in, and hands the connection back to that business" do
    as_app_role do
      Tenancy::Context.with(biz) do
        msg = Whatsapp::Sender.send_otp(phone: phone, code: "135791")
        expect(msg).to be_persisted
        expect(WhatsappMessage.where(id: msg.id).count).to eq(0) # no business's row: hidden from the business again
        expect(Branch.count).to be >= 1 # and the business still reads its own
      end
    end
    expect(WhatsappMessage.where(to_phone: phone, business_id: nil).count).to eq(1)
  end

  it "waits and tries again while the linked phone is reconnecting, then sends" do
    tries = 0
    allow(Whatsapp::Gateway).to receive(:send_text!) do
      tries += 1
      raise Whatsapp::Gateway::Temporary.new("The linked phone is reconnecting to WhatsApp.") if tries < 3
      "wamid.9"
    end
    msg = receipt
    described_class.perform_now(msg.id)
    expect(msg.reload).to have_attributes(status: "queued", error: "Waiting to send. The linked phone is reconnecting to WhatsApp.")
    perform_enqueued_jobs
    expect(tries).to eq(3)
    expect(msg.reload).to have_attributes(status: "sent", provider_message_id: "wamid.9", error: nil)
  end

  it "gives up after six tries and says why" do
    tries = 0
    allow(Whatsapp::Gateway).to receive(:send_text!) { tries += 1; raise Whatsapp::Gateway::Temporary.new("Gateway unreachable: connection refused") }
    msg = nil
    perform_enqueued_jobs { msg = receipt }
    expect(tries).to eq(6)
    expect(msg.reload).to have_attributes(status: "failed", error: "Not sent after 6 tries. Gateway unreachable: connection refused")
  end

  it "fails at once, without another try, when the gateway refuses for good" do
    tries = 0
    allow(Whatsapp::Gateway).to receive(:send_text!) { tries += 1; raise Api::Errors::Conflict.new("whatsapp.gateway", "No phone is linked. Scan the QR code in Settings, WhatsApp.") }
    msg = nil
    perform_enqueued_jobs { msg = receipt }
    expect(tries).to eq(1)
    expect(msg.reload).to have_attributes(status: "failed", error: "No phone is linked. Scan the QR code in Settings, WhatsApp.")
  end

  it "does not send a code that ran out while it waited" do
    msg = Whatsapp::Sender.send_otp(phone: phone, code: "112233")
    travel_to(10.minutes.from_now) { described_class.perform_now(msg.id) }
    expect(msg.reload).to have_attributes(status: "failed", error: "The code ran out before it could be sent")
    expect(calls).to be_empty
  end

  # A business may have its own template of the category "authentication" (Override on the shared login_otp copies
  # it), and a bulk send is paced over more than ten minutes: those are not codes and are not closed as run out.
  it "sends a business's own message late, whatever its category" do
    msg = receipt(kind: "authentication")
    travel_to(25.minutes.from_now) { described_class.perform_now(msg.id) }
    expect(msg.reload).to have_attributes(status: "sent", error: nil)
  end

  it "closes a message whose business is gone instead of sending it from EasAlpha's phone" do
    msg = receipt
    msg.update_columns(business_id: SecureRandom.uuid)
    described_class.perform_now(msg.id)
    expect(msg.reload.status).to eq("failed")
    expect(calls).to be_empty
  end

  it "attaches a bill only to a message for the customer the bill is of" do
    mine, other = within(biz) { [ Customer.create!(name: "Sana", phone: phone), Customer.create!(name: "Bilal", phone: "+923005550009") ] }
    allow(Customers::Bill).to receive(:build).and_return({ filename: "bill.pdf" })
    allow(Customers::BillPdf).to receive(:render).and_return("%PDF-1.4")
    documents = []
    allow(Whatsapp::Gateway).to receive(:send_document!) { |_sender, **k| documents << k[:filename]; "wamid.doc" }
    doc = ->(customer) { { "kind" => "customer_bill", "customer_id" => customer.id, "from" => "2026-12-01", "to" => "2026-12-31" } }

    theirs = receipt(customer_id: mine.id, variables: { text: "Your bill", document: doc.call(other) })
    described_class.perform_now(theirs.id)
    expect(documents).to be_empty
    expect(calls.size).to eq(1) # sent as plain text, no bill of someone else's

    own = receipt(customer_id: mine.id, variables: { text: "Your bill", document: doc.call(mine) })
    described_class.perform_now(own.id)
    expect(documents).to eq([ "bill.pdf" ])
  end

  describe "through the Meta Cloud API" do
    let(:requests) { [] }

    before do
      allow(Whatsapp::Provider).to receive(:cloud?).and_return(true)
      stub_const("ENV", ENV.to_h.merge("WHATSAPP_PHONE_NUMBER_ID" => "111", "WHATSAPP_ACCESS_TOKEN" => "meta-token"))
      within(biz) { Setting.write!(biz, { "whatsapp.provider" => "cloud" }) }
    end

    def meta_replies(klass, code, body)
      res = klass.new("1.1", code, "")
      res.instance_variable_set(:@read, true)
      res.body = body.to_json
      http = double("http")
      allow(http).to receive(:request) { |req| requests << req; res }
      allow(Net::HTTP).to receive(:start) { |*_args, **_opts, &blk| blk.call(http) }
    end

    # The receipt's text is "... order {{order_label}} at {{business_name}}. Total Rs {{total}}. Receipt: {{link}}":
    # four places, so four values in that order. Its stored list names five, in another order.
    it "gives the template one value for each place in its text, in the text's order, and nothing else" do
      meta_replies(Net::HTTPOK, "200", { messages: [ { id: "wamid.meta" } ] })
      msg = receipt(variables: { link: "https://x/r/1", total: 450, text: "rendered text", order_label: "T-12", business_name: "Queue Grill", receipt_number: "R-9" })
      described_class.perform_now(msg.id)
      expect(msg.reload).to have_attributes(status: "sent", provider_message_id: "wamid.meta")
      parameters = JSON.parse(requests.first.body).dig("template", "components", 0, "parameters").map { |p| p["text"] }
      expect(parameters).to eq([ "T-12", "Queue Grill", "450", "https://x/r/1" ])
    end

    it "follows the template's own list when its text is numbered Meta's way" do
      meta_replies(Net::HTTPOK, "200", { messages: [ { id: "wamid.meta2" } ] })
      within(biz) { WhatsappTemplate.create!(business_id: biz.id, name: "digital_receipt", language: "en", category: "utility", body: "Order {{1}} at {{2}}: Rs {{3}}", variables: %w[order_label business_name total], approval_status: "approved") }
      msg = receipt(variables: { total: 450, order_label: "T-12", business_name: "Queue Grill", text: "rendered text" })
      described_class.perform_now(msg.id)
      parameters = JSON.parse(requests.first.body).dig("template", "components", 0, "parameters").map { |p| p["text"] }
      expect(parameters).to eq([ "T-12", "Queue Grill", "450" ])
    end

    it "tries again when Meta is busy or does not answer, and fails for good on a refusal" do
      meta_replies(Net::HTTPServiceUnavailable, "503", { error: { message: "Service temporarily unavailable" } })
      busy = receipt
      described_class.perform_now(busy.id)
      expect(busy.reload).to have_attributes(status: "queued", error: "Waiting to send. The WhatsApp Cloud API is busy (503): Service temporarily unavailable")

      allow(Net::HTTP).to receive(:start).and_raise(Net::OpenTimeout.new("execution expired"))
      silent = receipt
      described_class.perform_now(silent.id)
      expect(silent.reload).to have_attributes(status: "queued", error: "Waiting to send. The WhatsApp Cloud API could not be reached: execution expired")

      meta_replies(Net::HTTPBadRequest, "400", { error: { message: "Template name does not exist" } })
      refused = receipt
      described_class.perform_now(refused.id)
      expect(refused.reload).to have_attributes(status: "failed", error: "Template name does not exist")
    end

    # The request left and no answer came back: Meta may have sent it, and cannot be asked to send "only once".
    it "does not send a second time when Meta took the request and the answer never came" do
      allow(Net::HTTP).to receive(:start).and_raise(Net::ReadTimeout.new)
      msg = receipt
      expect { described_class.perform_now(msg.id) }.not_to have_enqueued_job(described_class)
      expect(msg.reload).to have_attributes(status: "failed", error: "The WhatsApp Cloud API did not answer (ReadTimeout), so it is not known whether this message was sent. Send it again if the customer did not get it.")
    end
  end
end
