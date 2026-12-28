require "net/http"

module Whatsapp
  # Client for the easalpha-whatsapp gateway: a phone linked by scanning a QR code (WhatsApp Web style) that sends every
  # notification from that number. One session per business, and one for EasAlpha itself (PLATFORM): the phone the
  # super admin links, which carries login and invitation codes. Without a gateway URL the provider is unavailable.
  module Gateway
    module_function

    PLATFORM = "platform".freeze

    # The gateway could not send right now but may be able to shortly: the linked phone is reconnecting, or the
    # gateway is restarting (a deploy). WhatsappDeliveryJob tries again; any other refusal is final.
    class Temporary < Api::Errors::Conflict
      def initialize(message) = super("whatsapp.gateway_busy", message)
    end

    def url = ENV["WHATSAPP_GATEWAY_URL"].presence
    def token = ENV["WHATSAPP_GATEWAY_TOKEN"].to_s
    def configured? = url.present?
    # owner: a business, or PLATFORM.
    def session_id(owner = Current.business) = owner.is_a?(String) ? owner : owner.id.to_s

    def status(owner = Current.business)
      return unavailable("Gateway not configured: set WHATSAPP_GATEWAY_URL") unless configured?
      request(:get, "/sessions/#{session_id(owner)}")
    end

    def start!(owner = Current.business)
      return unavailable("Gateway not configured: set WHATSAPP_GATEWAY_URL") unless configured?
      request(:post, "/sessions/#{session_id(owner)}/start")
    end

    def logout!(owner = Current.business)
      return unavailable("Gateway not configured: set WHATSAPP_GATEWAY_URL") unless configured?
      request(:post, "/sessions/#{session_id(owner)}/logout")
    end

    def connected?(owner = Current.business) = status(owner)[:status] == "connected"

    # A phone that can send: connected now, or reconnecting by itself. A message made in that moment waits and is
    # retried (before 29 Dec 2026 it was stored as "logged" and never sent).
    def usable?(owner = Current.business) = can_send?(status(owner))

    # r: a status answer. A linked phone the gateway has stopped (WhatsApp refused the number, or another connection
    # took over: "disconnected" with linked true) cannot send until someone presses Connect again, so it does not count:
    # a receipt was reported sent and a login code promised, and neither could leave.
    def can_send?(r) = r[:status] == "connected" || (r[:linked] == true && r[:status] == "connecting")

    # The gateway was reached and answered. False when it is down or restarting: nothing was started or unlinked.
    def reached?(r) = r[:status] != "unavailable"

    # Sends plain text; returns the provider message id or raises. key: the message's own id. The gateway sends one
    # message for one key, so a try repeated after an answer that never came back (a timeout) does not send it twice.
    def send_text!(owner, to:, text:, key: nil)
      sent!(request(:post, "/sessions/#{session_id(owner)}/send", { to: to.to_s.delete("+"), text: text, key: key }.compact))
    end

    # The gateway takes a document of at most 10 MB.
    MAX_DOCUMENT_BYTES = 10.megabytes

    # Sends a file (a customer bill PDF) with the text as its caption; returns the provider message id or raises.
    def send_document!(owner, to:, text:, filename:, data:, mimetype: "application/pdf", key: nil)
      # Refused here with the reason, not sent and lost as a vague gateway error.
      if data.bytesize > MAX_DOCUMENT_BYTES
        size = ActiveSupport::NumberHelper.number_to_human_size(data.bytesize)
        raise Api::Errors::Conflict.new("whatsapp.document_too_large", "#{filename} is #{size}; the linked phone sends files up to 10 MB. Send a shorter period.")
      end
      sent!(request(:post, "/sessions/#{session_id(owner)}/send", { to: to.to_s.delete("+"), text: text, key: key,
                                                                    document: { base64: Base64.strict_encode64(data), filename: filename, mimetype: mimetype } }.compact, read_timeout: 60))
    end

    # The gateway says whether trying again can help (retryable); a gateway that did not answer at all can come back.
    def sent!(r)
      return r[:message_id] if r[:ok]
      message = r[:last_error] || "The linked phone could not send"
      raise Temporary.new(message) if r[:retryable] == true || r[:status] == "unavailable"
      raise Api::Errors::Conflict.new("whatsapp.gateway", message)
    end

    def unavailable(msg) = { status: "unavailable", qr: nil, phone: nil, last_error: msg }

    def request(verb, path, body = nil, read_timeout: 15)
      uri = URI("#{url}#{path}")
      req = verb == :get ? Net::HTTP::Get.new(uri) : Net::HTTP::Post.new(uri, "Content-Type" => "application/json")
      req["Authorization"] = "Bearer #{token}" if token.present?
      req.body = body.to_json if body
      res = Net::HTTP.start(uri.host, uri.port, use_ssl: uri.scheme == "https", open_timeout: 5, read_timeout: read_timeout) { |http| http.request(req) }
      data = JSON.parse(res.body) rescue {}
      data.transform_keys(&:to_sym).merge(ok: res.is_a?(Net::HTTPSuccess))
    rescue StandardError => e
      unavailable("Gateway unreachable: #{e.message}")
    end
  end
end
