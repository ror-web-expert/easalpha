module Api
  module V1
    # Inbound webhooks. WhatsApp status updates arrive here; the signature is checked when an app secret is set.
    class WebhooksController < ActionController::API
      # Meta's subscription handshake. With no WHATSAPP_VERIFY_TOKEN set nothing verifies: a known default would let
      # anyone subscribe the endpoint (review of 6 Nov 2026, A13).
      def whatsapp_verify
        expected = ENV["WHATSAPP_VERIFY_TOKEN"].presence
        if expected && params["hub.mode"] == "subscribe" && ActiveSupport::SecurityUtils.secure_compare(params["hub.verify_token"].to_s, expected)
          render plain: params["hub.challenge"]
        else
          head :forbidden
        end
      end

      def whatsapp
        secret = ENV["WHATSAPP_APP_SECRET"].to_s
        # Fail closed: the Cloud API webhook is only accepted when its app secret is configured and the body is signed.
        return render(json: { error: { code: "webhook.unconfigured", message: "WHATSAPP_APP_SECRET is not set" } }, status: :service_unavailable) if secret.blank?
        expected = "sha256=" + OpenSSL::HMAC.hexdigest("SHA256", secret, request.raw_post)
        return head :unauthorized unless ActiveSupport::SecurityUtils.secure_compare(expected, request.headers["X-Hub-Signature-256"].to_s)
        body = JSON.parse(request.raw_post) rescue {}
        Array(body["entry"]).each do |entry|
          Array(entry["changes"]).each do |change|
            # No business is set on a webhook, and Row-Level Security then hides every message: read them unscoped.
            Tenancy::Context.unscoped do
              Array(change.dig("value", "statuses")).each do |st|
                msg = WhatsappMessage.find_by(provider_message_id: st["id"])
                next unless msg
                case st["status"]
                when "sent" then msg.update!(status: "sent", sent_at: Time.at(st["timestamp"].to_i))
                when "delivered" then msg.update!(status: "delivered", delivered_at: Time.at(st["timestamp"].to_i))
                when "read" then msg.update!(status: "read", read_at: Time.at(st["timestamp"].to_i))
                when "failed" then msg.update!(status: "failed", error: st.dig("errors", 0, "title"))
                end
              end
            end
            Array(change.dig("value", "messages")).each do |m|
              text = m.dig("text", "body").to_s.strip.upcase
              next unless text == "STOP"
              phone = "+#{m['from']}"
              # Only the businesses that actually messaged this phone: STOP never touches a tenant that never wrote to it.
              Tenancy::Context.unscoped do
                business_ids = WhatsappMessage.where(to_phone: phone).where.not(business_id: nil).distinct.pluck(:business_id)
                Customer.unscoped.where(business_id: business_ids, phone: phone).update_all(whatsapp_opt_in: false, opted_out_at: Time.current) if business_ids.any?
              end
            end
          end
        end
        head :ok
      end
      # POST /webhooks/whatsapp_gateway  { session, events: [ { type: "status", message_id, status, at, error? } | { type: "stop", from } ] }
      # What a linked phone tells the easalpha-whatsapp gateway, passed on with the token the two share: a message was
      # delivered or read, or a customer answered STOP. session is the business's id, or "platform" for EasAlpha's own
      # phone. Before 29 Dec 2026 only the Meta Cloud API reported either, so on a linked phone "sent" was the last
      # anyone heard of a message and STOP did nothing.
      def whatsapp_gateway
        token = ENV["WHATSAPP_GATEWAY_TOKEN"].to_s
        given = request.authorization.to_s.delete_prefix("Bearer ").strip
        return head :unauthorized if token.blank? || !ActiveSupport::SecurityUtils.secure_compare(given, token)
        session = params[:session].to_s
        Tenancy::Context.unscoped do
          business = session == Whatsapp::Gateway::PLATFORM ? nil : Business.find_by(id: session)
          return head :not_found if business.nil? && session != Whatsapp::Gateway::PLATFORM
          Array(params[:events]).first(500).each do |e|
            case e[:type].to_s
            when "status" then gateway_status!(business, e)
            when "stop" then gateway_stop!(business, e) if business
            end
          end
        end
        head :ok
      end

      # POST /webhooks/foodpanda/:slug  body signed with X-Signature: sha256=HMAC(secret, body)
      def foodpanda
        business = Tenancy::Context.unscoped { Business.find_by(slug: params[:slug]) }
        return render json: { error: { code: "not_found" } }, status: :not_found unless business
        body = request.raw_post
        return render json: { error: { code: "signature.invalid", message: "Bad signature" } }, status: :unauthorized unless Aggregators::Foodpanda.signature_valid?(business, body, request.headers["X-Signature"])
        payload = JSON.parse(body) rescue {}
        ev = Tenancy::Context.with(business) { Aggregators::Foodpanda.ingest!(business, payload) }
        render json: { ok: true, event_id: ev.id, status: ev.status, order_id: ev.order_id }
      rescue Api::Errors::ApiError => e
        render json: { error: { code: e.code, message: e.message } }, status: e.status
      end

      private

      # Forward only: sent, then delivered, then read; or sent, then failed when WhatsApp refused it after taking it
      # (a number it has restricted from writing to new people: every message read "sent" and none arrived). A message
      # of another session, or one that already failed, is left alone.
      def gateway_status!(business, e)
        msg = WhatsappMessage.find_by(business_id: business&.id, provider_message_id: e[:message_id].to_s.presence || "-")
        return unless msg
        at = e[:at].to_i.positive? ? Time.at(e[:at].to_i) : Time.current
        at = Time.current if at > 1.day.from_now
        case e[:status].to_s
        when "delivered" then msg.update!(status: "delivered", delivered_at: at) if msg.status == "sent"
        when "read" then msg.update!(status: "read", read_at: at, delivered_at: msg.delivered_at || at) if msg.status.in?(%w[sent delivered])
        when "failed" then msg.update!(status: "failed", error: (e[:error].to_s.presence || "WhatsApp refused this message")[0, 500]) if msg.status == "sent"
        end
      end

      # The customer of this business with that number, as theirs or as the guardian's, is opted out: no campaigns,
      # birthday offers or bulk sends to them until the business switches WhatsApp on again on their page.
      def gateway_stop!(business, e)
        phone = "+#{e[:from].to_s.gsub(/\D/, '')}"
        return unless phone.match?(/\A\+[1-9]\d{7,14}\z/)
        Customer.unscoped.where(business_id: business.id).where("phone = :p OR guardian_phone = :p", p: phone)
                .update_all(whatsapp_opt_in: false, opted_out_at: Time.current, updated_at: Time.current)
      end
    end
  end
end
