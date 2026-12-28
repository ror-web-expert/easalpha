require "net/http"

class WhatsappDeliveryJob < ApplicationJob
  queue_as :messages

  ATTEMPTS = 6

  # The linked phone is reconnecting, or the gateway is restarting during a deploy: wait and try again, about 16
  # minutes in all, then say why it was not sent. Before 29 Dec 2026 the first failed try was final.
  retry_on Whatsapp::Gateway::Temporary, wait: :polynomially_longer, attempts: ATTEMPTS do |job, error|
    job.give_up!(error)
  end

  def perform(message_id)
    # The message is read with no business set, then sent as its business. The job worker has no business of its own,
    # and Row-Level Security hides every message from it there: the job found nothing and sent nothing, so on
    # production no message was ever sent and each stayed "queued" (found 29 Dec 2026; the specs never saw it,
    # their database left whatsapp_messages out of the policies).
    Tenancy::Context.unscoped do
      msg = WhatsappMessage.find_by(id: message_id)
      next unless msg && msg.status == "queued"
      business = msg.business_id && Business.find_by(id: msg.business_id)
      next msg.update!(status: "failed", error: "The business this message belongs to no longer exists") if msg.business_id && business.nil?
      business ? Tenancy::Context.with(business) { deliver(msg, business) } : deliver(msg, nil)
    end
  end

  # Every try failed for a passing reason: the message is closed with the last one.
  def give_up!(error)
    Tenancy::Context.unscoped do
      msg = WhatsappMessage.find_by(id: arguments.first)
      msg.update!(status: "failed", error: "Not sent after #{ATTEMPTS} tries. #{error.message}"[0, 500]) if msg&.status == "queued"
    end
  end

  private

  def deliver(msg, business)
    # A code is good for ten minutes: one that waited that long behind a reconnecting phone is not sent late. Only
    # EasAlpha's own codes (no business): a business's template may be of the category "authentication" too, and its
    # bulk send is paced over more than ten minutes.
    return msg.update!(status: "failed", error: "The code ran out before it could be sent") if business.nil? && msg.kind == "authentication" && msg.created_at < (OtpCode::TTL - 1.minute).ago
    case route(business)
    when :phone then through_linked_phone(msg, business || Whatsapp::Gateway::PLATFORM)
    when :cloud then through_cloud(msg)
    else msg.update!(status: "logged")
    end
  rescue Whatsapp::Gateway::Temporary => e
    # Still queued: the Send Logs say what it is waiting for, and retry_on brings the job back.
    msg.update_columns(error: "Waiting to send. #{e.message}"[0, 500], updated_at: Time.current)
    raise
  rescue StandardError => e
    msg.update!(status: "failed", error: e.message.to_s[0, 500])
  end

  # A business sends through its linked phone or the Meta Cloud API, as it chose. A message of no business (a login
  # or invitation code) goes through EasAlpha's own sender: the Cloud API, else EasAlpha's own linked phone.
  def route(business)
    return :phone if business && Whatsapp::Provider.mode(business) == "web"
    return :cloud if Whatsapp::Provider.cloud?
    :phone if business.nil? && Whatsapp::Gateway.configured?
  end

  # The linked phone sends plain text: the template body with its variables filled, or the pre-rendered text.
  def through_linked_phone(msg, owner)
    text = msg.variables["text"].presence || render_template(msg)
    doc = document_for(msg)
    # key: a try repeated after a timeout gets the first try's answer from the gateway, not a second message.
    id = doc ? Whatsapp::Gateway.send_document!(owner, to: msg.to_phone, text: text, filename: doc[:filename], data: doc[:data], key: msg.id) : Whatsapp::Gateway.send_text!(owner, to: msg.to_phone, text: text, key: msg.id)
    msg.update!(status: "sent", sent_at: Time.current, provider_message_id: id, error: nil)
  end

  # A Meta template takes one value for each place in its text, in the order the text uses them, and nothing else:
  # the message also keeps the rendered text and other values, and Meta refuses a wrong number of parameters.
  def through_cloud(msg)
    names = cloud_parameters(msg)
    uri = URI("https://graph.facebook.com/v20.0/#{ENV.fetch('WHATSAPP_PHONE_NUMBER_ID')}/messages")
    req = Net::HTTP::Post.new(uri, "Content-Type" => "application/json", "Authorization" => "Bearer #{ENV['WHATSAPP_ACCESS_TOKEN']}")
    req.body = { messaging_product: "whatsapp", to: msg.to_phone.delete("+"), type: "template",
                 template: { name: msg.template_name, language: { code: "en" }, components: [ { type: "body", parameters: names.map { |n| { type: "text", text: msg.variables[n.to_s].to_s } } } ] } }.to_json
    res = begin
      Net::HTTP.start(uri.host, uri.port, use_ssl: true, open_timeout: 5, read_timeout: 15) { |http| http.request(req) }
    rescue Net::OpenTimeout, SocketError, Errno::ECONNREFUSED, Errno::EHOSTUNREACH, Errno::ENETUNREACH => e
      # Meta was never reached, so nothing was sent: try again. (A message left "queued" here stayed queued for good.)
      raise Whatsapp::Gateway::Temporary.new("The WhatsApp Cloud API could not be reached: #{e.message}")
    rescue Timeout::Error, SystemCallError, OpenSSL::SSL::SSLError, EOFError => e
      # The request left and no answer came back: Meta may have sent it, and has no way to be asked "only once", so
      # it is not sent a second time.
      return msg.update!(status: "failed", error: "The WhatsApp Cloud API did not answer (#{e.class.name.demodulize}), so it is not known whether this message was sent. Send it again if the customer did not get it.")
    end
    body = JSON.parse(res.body) rescue {}
    reason = body.dig("error", "message") || res.body.to_s[0, 500]
    raise Whatsapp::Gateway::Temporary.new("The WhatsApp Cloud API is busy (#{res.code}): #{reason}") if res.is_a?(Net::HTTPServerError) || res.code == "429"
    return msg.update!(status: "sent", sent_at: Time.current, provider_message_id: body.dig("messages", 0, "id"), error: nil) if res.is_a?(Net::HTTPSuccess)
    msg.update!(status: "failed", error: reason)
  end

  # The names to send, in order. A text written with names ({{code}}): the names in the order the text first uses
  # them. A text written Meta's way ({{1}}): the template's own list. The list alone is not enough: for a template a
  # business made it holds every variable there is, and the shared receipt lists one its text never uses.
  def cloud_parameters(msg)
    tpl = template_for(msg) or return msg.variables.keys - %w[text document]
    tpl.body.to_s.match?(/\{\{\d+\}\}/) ? Array(tpl.variables) : Whatsapp::Account.placeholders(tpl.body)
  end

  # A message can carry a document to attach, described rather than stored: the bill is rebuilt from the ledger.
  # Only the bill of the customer the message is for.
  def document_for(msg)
    d = msg.variables["document"]
    return nil unless d.is_a?(Hash) && d["kind"] == "customer_bill" && msg.customer_id.present? && d["customer_id"].to_s == msg.customer_id.to_s
    customer = Customer.find_by(id: d["customer_id"]) or return nil
    bill = Customers::Bill.build(customer, from: Date.parse(d["from"]), to: Date.parse(d["to"]), due_on: d["due_on"].present? ? Date.parse(d["due_on"]) : nil)
    { filename: bill[:filename], data: Customers::BillPdf.render([ bill ]) }
  end

  # The business's own template of that name, else EasAlpha's English one. With no business only the English one:
  # a lookup by name alone also matched the Urdu row, and a login code went out in either language by chance.
  def template_for(msg)
    (msg.business_id && WhatsappTemplate.where(business_id: msg.business_id, name: msg.template_name).first) ||
      WhatsappTemplate.where(business_id: nil, name: msg.template_name, language: "en").first
  end

  def render_template(msg)
    body = template_for(msg)&.body || msg.variables.values.join(" ")
    msg.variables.reduce(body) { |s, (k, v)| s.gsub("{{#{k}}}", v.to_s).gsub("{#{k}}", v.to_s) }
  end
end
