require "rails_helper"

# Manual Send, Bulk Send, what a linked phone reports back, and EasAlpha's own phone (29 Dec 2026 review).
RSpec.describe "WhatsApp sending", type: :request do
  let!(:owner) { signup_business(name: "Karachi Grill") }
  let(:biz) { owner.business }
  let(:headers) { auth_headers(owner) }
  let(:status_calls) { [] }

  before do
    WhatsappTemplate.seed_defaults!
    allow(Whatsapp::Provider).to receive(:cloud?).and_return(false)
    allow(Whatsapp::Gateway).to receive(:configured?).and_return(true)
    allow(Whatsapp::Gateway).to receive(:status) { |who| status_calls << who; { status: "connected", linked: true, phone: "+923000000000" } }
  end

  def customer!(name, **attrs) = within(biz) { Customer.create!({ name: name, phone: "+92300#{format('%07d', rand(10**7))}" }.merge(attrs)) }
  def template!(name, body) = within(biz) { WhatsappTemplate.create!(business_id: biz.id, name: name, language: "en", category: "utility", body: body, approval_status: "approved") }
  def delivery_jobs = enqueued_jobs.select { |j| j[:job] == WhatsappDeliveryJob }

  it "fills {{double}} and {single} braces alike" do
    expect(Whatsapp::Account.render("Salam {{customer_name}}, {customer_name}: Rs {{new_balance}}", customer_name: "Ali", new_balance: 250)).to eq("Salam Ali, Ali: Rs 250")
  end

  describe "Manual Send" do
    let(:ali) { customer!("Ali") }

    it "refuses a template whose variables cannot be filled, and names them" do
      api_post "/api/v1/whatsapp/send", { customer_id: ali.id, template: "voucher" }, headers: headers
      expect(response).to have_http_status(:bad_request)
      expect(json[:error]).to include(code: "whatsapp.template_variables",
                                      message: "The template voucher needs {code}, {value}, {min_spend}, and {expires_on}, which cannot be filled here. Choose another template, or give the order it is about.")
      api_post "/api/v1/whatsapp/send", { customer_id: ali.id, template: "login_otp" }, headers: headers # a code is not a message for a customer
      expect(json[:error][:code]).to eq("whatsapp.template_not_for_customers")
      api_post "/api/v1/whatsapp/send", { customer_id: ali.id, template: "account_receipt" }, headers: headers # about an order, none given
      expect(json[:error][:message]).to include("{order_number}, {order_total}, and {order_items}")
      within(biz) { expect(WhatsappMessage.count).to eq(0) }

      template!("thanks", "Thank you {{customer_name}}, see you at {business_name}. Code {promo}.")
      api_post "/api/v1/whatsapp/send", { customer_id: ali.id, template: "thanks", variables: { promo: "EID10" } }, headers: headers
      expect(response).to have_http_status(:created)
      expect(json[:text]).to eq("Thank you Ali, see you at Karachi Grill. Code EID10.")
    end

    it "takes typed values as text only: nobody attaches another customer's bill" do
      other = customer!("Bilal")
      api_post "/api/v1/whatsapp/send", { customer_id: ali.id, template: "account_statement",
                                          variables: { text: "replaced", document: { kind: "customer_bill", customer_id: other.id, from: "2026-12-01", to: "2026-12-31" } } }, headers: headers
      expect(response).to have_http_status(:created)
      msg = within(biz) { WhatsappMessage.find(json[:id]) }
      expect(msg.variables).not_to have_key("document")
      expect(msg.variables["text"]).to include("Ali").and include("your account balance")
    end
  end

  describe "Bulk Send" do
    it "skips customers with no phone or who opted out, asks the gateway once, and spaces the messages out" do
      api_patch "/api/v1/settings", { values: { "whatsapp.advanced.min_delay_seconds" => 3, "whatsapp.advanced.max_delay_seconds" => 5 } }, headers: headers
      customers = [ customer!("Ali"), customer!("Bina"), customer!("Dawood"), customer!("No Phone", phone: nil), customer!("Said Stop", opted_out_at: 1.day.ago) ]
      status_calls.clear
      freeze_time do
        api_post "/api/v1/whatsapp/bulk", { template: "account_statement", customer_ids: customers.map(&:id) }, headers: headers
        expect(response).to have_http_status(:created)
        expect(json).to eq(sent: 3, skipped: 2)
        expect(status_calls.size).to eq(1)
        waits = delivery_jobs.map { |j| j[:at] ? (Time.zone.at(j[:at]) - Time.current).round : 0 }.sort
        expect(waits.first).to eq(0) # the first leaves at once
        expect(waits.each_cons(2).map { |a, b| b - a }).to all(be_between(3, 5)) # each of the others a pause after the one before
      end
      within(biz) { expect(WhatsappMessage.pluck(:status).uniq).to eq([ "queued" ]) }
    end

    # "account_read_only" fills from the business name alone, so the variable check lets it through: it tells the
    # reader that their EasAlpha account is read-only. It is EasAlpha's notice to an owner, not a message for customers.
    it "refuses EasAlpha's own notices to owners and staff, in Bulk Send and Manual Send, and marks them in the template list" do
      ali = customer!("Ali")
      api_post "/api/v1/whatsapp/bulk", { template: "account_read_only", customer_ids: [ ali.id ] }, headers: headers
      expect(response).to have_http_status(:bad_request)
      expect(json[:error]).to include(code: "whatsapp.template_not_for_customers", message: "The template account_read_only is a notice for owners and staff, not a message for customers. Choose another template.")
      api_post "/api/v1/whatsapp/send", { customer_id: ali.id, template: "account_read_only" }, headers: headers
      expect(response).to have_http_status(:bad_request)
      expect(delivery_jobs).to be_empty
      within(biz) { expect(WhatsappMessage.count).to eq(0) }

      get "/api/v1/whatsapp/templates", headers: headers
      flags = json[:data].to_h { |t| [ [ t[:name], t[:shared] ], t[:for_customers] ] }
      expect(flags).to include([ "account_read_only", true ] => false, [ "login_otp", true ] => false, [ "account_statement", true ] => true)

      # The business's own template of that name is its own to send.
      template!("account_read_only", "{business_name} is closed for Eid, {customer_name}.")
      api_post "/api/v1/whatsapp/send", { customer_id: ali.id, template: "account_read_only" }, headers: headers
      expect(response).to have_http_status(:created)
      expect(json[:text]).to eq("Karachi Grill is closed for Eid, Ali.")
    end

    it "refuses a template that needs an order before anything is queued" do
      customer!("Ali")
      api_post "/api/v1/whatsapp/bulk", { template: "account_receipt", segment: "opted_in" }, headers: headers
      expect(response).to have_http_status(:bad_request)
      expect(json[:error][:message]).to include("A bulk send has no order")
      expect(delivery_jobs).to be_empty
      get "/api/v1/whatsapp/variables", headers: headers
      expect(json[:bulk]).to eq(%w[customer_name khata_no business_name new_balance previous_balance loyalty_points due_amount])
      expect(json[:order]).to eq(%w[order_number order_total discount service_charge order_items])
    end

    # The screens choose which templates to offer from these two lists, so they must be what is really filled.
    it "names exactly the variables a customer and an order fill" do
      ali = customer!("Ali")
      order = instance_double(Order, label: "#12", total_minor: 150_000, discount_minor: 0, service_charge_minor: 0, items: [])
      within(biz) do
        expect(Whatsapp::Account.variables_for(ali).keys.map(&:to_s)).to match_array(Whatsapp::Account::BASE_VARIABLES)
        expect(Whatsapp::Account.variables_for(ali, order: order).keys.map(&:to_s)).to match_array(Whatsapp::Account::BASE_VARIABLES + Whatsapp::Account::ORDER_VARIABLES)
      end
    end

    it "sends at once through the Meta Cloud API, which paces itself" do
      allow(Whatsapp::Provider).to receive(:cloud?).and_return(true)
      api_patch "/api/v1/settings", { values: { "whatsapp.provider" => "cloud" } }, headers: headers
      ids = [ customer!("Ali"), customer!("Bina") ].map(&:id)
      api_post "/api/v1/whatsapp/bulk", { template: "account_statement", customer_ids: ids }, headers: headers
      expect(json).to eq(sent: 2, skipped: 0)
      expect(delivery_jobs.map { |j| j[:at] }).to all(be_nil)
    end
  end

  # A campaign is the largest burst an ordinary number sends: every opted-in customer at once.
  it "spaces out the messages of a campaign too, and skips whoever answered STOP" do
    api_patch "/api/v1/settings", { values: { "whatsapp.advanced.min_delay_seconds" => 4, "whatsapp.advanced.max_delay_seconds" => 6 } }, headers: headers
    3.times { |i| customer!("Guest #{i}", whatsapp_opt_in: true) }
    customer!("Said Stop", whatsapp_opt_in: true, opted_out_at: 1.day.ago)
    status_calls.clear
    freeze_time do
      api_post "/api/v1/campaigns", { name: "Eid", body: "Eid Mubarak {name}", segment: { kind: "all" }, send_now: true }, headers: headers
      expect(response).to have_http_status(:created)
      expect(json).to include(status: "sent", sent_count: 3, skipped_count: 1)
      expect(status_calls.size).to eq(1)
      waits = delivery_jobs.map { |j| j[:at] ? (Time.zone.at(j[:at]) - Time.current).round : 0 }.sort
      expect(waits.first).to eq(0)
      expect(waits.each_cons(2).map { |a, b| b - a }).to all(be_between(4, 6))
    end
  end

  it "hands a message to the queue only once the transaction that made it has committed, and never after a rollback" do
    send_it = -> { within(biz) { Whatsapp::Sender.deliver(phone: "+923001234567", template: "digital_receipt", variables: { text: "Your receipt" }, business: biz) } }
    msg = nil
    ActiveRecord::Base.transaction do
      msg = send_it.call
      expect(msg.status).to eq("queued")
      expect(delivery_jobs).to be_empty # the row is not saved for good yet: a job now would find nothing to send
    end
    expect(delivery_jobs.map { |j| j[:args] }).to eq([ [ msg.id ] ])

    ActiveRecord::Base.transaction do
      send_it.call
      raise ActiveRecord::Rollback
    end
    expect(delivery_jobs.size).to eq(1)
    within(biz) { expect(WhatsappMessage.count).to eq(1) }

    # The queue cannot be reached: logged, and the sale or payment that made the message is not failed by it.
    allow(WhatsappDeliveryJob).to receive(:perform_later).and_raise(ActiveRecord::ConnectionNotEstablished, "queue database is down")
    expect { ActiveRecord::Base.transaction { send_it.call } }.not_to raise_error
    expect { send_it.call }.not_to raise_error
  end

  it "keeps a message waiting, not lost, when the linked phone is reconnecting at that moment" do
    allow(Whatsapp::Gateway).to receive(:status).and_return({ status: "connecting", linked: true })
    api_post "/api/v1/whatsapp/send", { customer_id: customer!("Ali").id, template: "account_statement" }, headers: headers
    expect(json[:status]).to eq("queued")
    get "/api/v1/whatsapp/connection", headers: headers
    expect(json).to include(status: "connecting", linked: true)

    allow(Whatsapp::Gateway).to receive(:status).and_return({ status: "disconnected", linked: false })
    api_post "/api/v1/whatsapp/send", { customer_id: customer!("Bina").id, template: "account_statement" }, headers: headers
    expect(json[:status]).to eq("logged") # no phone linked at all: stored, as before
  end

  describe "what the gateway reports (POST /webhooks/whatsapp_gateway)" do
    let(:gateway_headers) { { "Authorization" => "Bearer gw-secret" } }
    before { stub_const("ENV", ENV.to_h.merge("WHATSAPP_GATEWAY_TOKEN" => "gw-secret")) }

    def sent_message!(business, id, phone: "+923001234567")
      attrs = { business_id: business&.id, to_phone: phone, template_name: "digital_receipt", kind: "utility", status: "sent", sent_at: Time.current, provider_message_id: id, variables: {} }
      business ? within(business) { WhatsappMessage.create!(attrs) } : WhatsappMessage.create!(attrs)
    end

    it "needs the gateway's token" do
      api_post "/api/v1/webhooks/whatsapp_gateway", { session: biz.id, events: [] }
      expect(response).to have_http_status(:unauthorized)
      api_post "/api/v1/webhooks/whatsapp_gateway", { session: biz.id, events: [] }, headers: { "Authorization" => "Bearer wrong" }
      expect(response).to have_http_status(:unauthorized)
      stub_const("ENV", ENV.to_h.merge("WHATSAPP_GATEWAY_TOKEN" => ""))
      api_post "/api/v1/webhooks/whatsapp_gateway", { session: biz.id, events: [] }, headers: { "Authorization" => "Bearer " }
      expect(response).to have_http_status(:unauthorized)
    end

    it "marks a message delivered, then read, and never backwards or across businesses" do
      other = signup_business(name: "Other Cafe").business
      mine, theirs, failed = sent_message!(biz, "MSG1"), sent_message!(other, "MSG2"), sent_message!(biz, "MSG3")
      failed.update_columns(status: "failed")
      api_post "/api/v1/webhooks/whatsapp_gateway", { session: biz.id, events: [
        { type: "status", message_id: "MSG1", status: "delivered", at: 1_798_400_000 },
        { type: "status", message_id: "MSG2", status: "read", at: 1_798_400_000 }, # another business's message
        { type: "status", message_id: "MSG3", status: "read", at: 1_798_400_000 }, # failed stays failed
        { type: "status", message_id: "NOPE", status: "read", at: 1_798_400_000 }
      ] }, headers: gateway_headers
      expect(response).to have_http_status(:ok)
      expect(mine.reload).to have_attributes(status: "delivered", delivered_at: Time.zone.at(1_798_400_000), read_at: nil)
      expect([ theirs.reload.status, failed.reload.status ]).to eq(%w[sent failed])

      api_post "/api/v1/webhooks/whatsapp_gateway", { session: biz.id, events: [ { type: "status", message_id: "MSG1", status: "read", at: 1_798_400_060 } ] }, headers: gateway_headers
      api_post "/api/v1/webhooks/whatsapp_gateway", { session: biz.id, events: [ { type: "status", message_id: "MSG1", status: "delivered", at: 1_798_400_090 } ] }, headers: gateway_headers
      expect(mine.reload).to have_attributes(status: "read", read_at: Time.zone.at(1_798_400_060), delivered_at: Time.zone.at(1_798_400_000))
    end

    # WhatsApp took the message and then refused it (a number it has restricted from writing to new people): before,
    # such a message read "sent" for good while nothing arrived.
    it "marks a message WhatsApp refused after taking it as failed, with the reason, and only a message that was sent" do
      refused, delivered, plain = sent_message!(biz, "MSG1"), sent_message!(biz, "MSG2"), sent_message!(biz, "MSG3")
      delivered.update_columns(status: "delivered")
      reason = "WhatsApp refused this message (463): it has restricted this number from writing to people it has no chat with yet."
      api_post "/api/v1/webhooks/whatsapp_gateway", { session: biz.id, events: [
        { type: "status", message_id: "MSG1", status: "failed", at: 1_798_400_000, error: reason },
        { type: "status", message_id: "MSG2", status: "failed", at: 1_798_400_000, error: reason }, # it arrived: left alone
        { type: "status", message_id: "MSG3", status: "failed", at: 1_798_400_000 } # an older gateway gives no reason
      ] }, headers: gateway_headers
      expect(response).to have_http_status(:ok)
      expect(refused.reload).to have_attributes(status: "failed", error: reason)
      expect(delivered.reload).to have_attributes(status: "delivered", error: nil)
      expect(plain.reload).to have_attributes(status: "failed", error: "WhatsApp refused this message")
      # A late "delivered" for the refused one changes nothing.
      api_post "/api/v1/webhooks/whatsapp_gateway", { session: biz.id, events: [ { type: "status", message_id: "MSG1", status: "delivered", at: 1_798_400_090 } ] }, headers: gateway_headers
      expect(refused.reload.status).to eq("failed")
    end

    it "opts out the customer who answered STOP, at that business only, by their number or the guardian's" do
      other = signup_business(name: "Other Cafe").business
      number = "+923005550001"
      ali = customer!("Ali", phone: number, whatsapp_opt_in: true)
      child = customer!("Child", phone: nil, guardian_phone: number, whatsapp_opt_in: true)
      bina = customer!("Bina", whatsapp_opt_in: true)
      elsewhere = within(other) { Customer.create!(name: "Ali again", phone: number, whatsapp_opt_in: true) }
      api_post "/api/v1/webhooks/whatsapp_gateway", { session: biz.id, events: [ { type: "stop", from: "923005550001" }, { type: "stop", from: "nonsense" } ] }, headers: gateway_headers
      expect(response).to have_http_status(:ok)
      expect([ ali, child ].map { |c| within(biz) { c.reload }.then { |r| [ r.whatsapp_opt_in, r.opted_out_at.present? ] } }).to all(eq([ false, true ]))
      expect([ within(biz) { bina.reload }, within(other) { elsewhere.reload } ].map(&:opted_out_at)).to all(be_nil)

      api_post "/api/v1/whatsapp/bulk", { template: "account_statement", customer_ids: [ ali.id, bina.id ] }, headers: headers
      expect(json).to eq(sent: 1, skipped: 1) # and a bulk send now leaves Ali out
    end

    it "takes the reports of EasAlpha's own phone, and answers 404 for a session it does not know" do
      code = sent_message!(nil, "CODE1")
      api_post "/api/v1/webhooks/whatsapp_gateway", { session: "platform", events: [ { type: "status", message_id: "CODE1", status: "read", at: 1_798_400_000 }, { type: "stop", from: "923005550001" } ] }, headers: gateway_headers
      expect(response).to have_http_status(:ok)
      expect(code.reload.status).to eq("read")
      api_post "/api/v1/webhooks/whatsapp_gateway", { session: SecureRandom.uuid, events: [] }, headers: gateway_headers
      expect(response).to have_http_status(:not_found)
      api_post "/api/v1/webhooks/whatsapp_gateway", { session: "not-an-id", events: [] }, headers: gateway_headers
      expect(response).to have_http_status(:not_found)
    end
  end

  describe "EasAlpha's own phone (super admin)" do
    let(:admin) { create(:super_admin) }
    let(:super_headers) do
      api_post "/api/v1/super/login", { email: admin.email, password: "supersecret1" }
      { "Authorization" => "Bearer #{json[:access_token]}" }
    end

    it "is linked, shown and unlinked by the super admin only, as the gateway's \"platform\" session" do
      get "/api/v1/super/whatsapp/connection", headers: headers
      expect(response).to have_http_status(:unauthorized) # a business owner is not a super admin

      asked = []
      allow(Whatsapp::Gateway).to receive(:status) { |who| asked << who; { status: "disconnected", linked: false } }
      allow(Whatsapp::Gateway).to receive(:start!) { |who| asked << who; { status: "qr", qr: "data:image/png;base64,AAA", linked: false } }
      allow(Whatsapp::Gateway).to receive(:logout!) { |who| asked << who; { status: "disconnected", linked: false } }
      Whatsapp::Sender.send_otp(phone: "+923001234567", code: "111222") # stored only: nothing can carry it yet

      get "/api/v1/super/whatsapp/connection", headers: super_headers
      expect(response).to have_http_status(:ok)
      expect(json).to include(status: "disconnected", linked: false, gateway_configured: true, cloud_configured: false, codes_available: false)
      expect(json[:codes]).to eq(sent: 0, waiting: 0, failed: 0, not_sent: 1)
      api_post "/api/v1/super/whatsapp/connection/start", {}, headers: super_headers
      expect(response).to have_http_status(:accepted)
      expect(json).to include(status: "qr", qr: "data:image/png;base64,AAA")
      allow(Whatsapp::Gateway).to receive(:status) { |who| asked << who; { status: "connected", linked: true, phone: "+923437172731" } }
      get "/api/v1/super/whatsapp/connection", headers: super_headers
      expect(json).to include(status: "connected", phone: "+923437172731", codes_available: true)
      api_post "/api/v1/super/whatsapp/connection/logout", {}, headers: super_headers
      expect(json).to include(status: "disconnected", codes_available: false)
      expect(asked.uniq).to eq([ "platform" ])
    end

    it "does not say codes can be sent through a phone WhatsApp has stopped, nor that a phone was unlinked when the gateway was not reached" do
      allow(Whatsapp::Gateway).to receive(:status).and_return({ status: "disconnected", linked: true, last_error: "Another connection took over this WhatsApp link. Press Connect again." })
      get "/api/v1/super/whatsapp/connection", headers: super_headers
      expect(json).to include(status: "disconnected", linked: true, codes_available: false)
      allow(Whatsapp::Gateway).to receive(:status).and_return({ status: "connecting", linked: true })
      get "/api/v1/super/whatsapp/connection", headers: super_headers
      expect(json).to include(codes_available: true) # reconnecting by itself: a code waits and is sent

      allow(Whatsapp::Gateway).to receive(:logout!).and_return(Whatsapp::Gateway.unavailable("Gateway unreachable: connection refused"))
      api_post "/api/v1/super/whatsapp/connection/logout", {}, headers: super_headers
      expect(response).to have_http_status(:conflict)
      expect(json[:error]).to include(code: "whatsapp.gateway_unreachable")
    end
  end
end
