module Api
  module V1
    module Super
      # EasAlpha's own WhatsApp phone, linked by QR code like a business's. It carries what no business's phone may:
      # login and invitation codes (29 Dec 2026 review). Until it is linked (or the Meta Cloud API is set up) no code
      # leaves, and in production the person asking for one is told so.
      class WhatsappController < BaseController
        before_action :authenticate_super!

        def connection = render(json: payload(Whatsapp::Gateway.status(Whatsapp::Gateway::PLATFORM)))
        def start_connection = render(json: payload(Whatsapp::Gateway.start!(Whatsapp::Gateway::PLATFORM)), status: :accepted)
        def logout_connection
          r = Whatsapp::Gateway.logout!(Whatsapp::Gateway::PLATFORM)
          raise Api::Errors::Conflict.new("whatsapp.gateway_unreachable", "The WhatsApp server could not be reached, so the phone is still linked. Try again in a minute.") unless Whatsapp::Gateway.reached?(r)
          render json: payload(r)
        end

        private

        def payload(r)
          linked = r[:linked] == true
          { status: r[:status] || "disconnected", qr: r[:qr], phone: r[:phone], connected_at: r[:connected_at], last_error: r[:last_error], linked: linked,
            gateway_configured: Whatsapp::Gateway.configured?, cloud_configured: Whatsapp::Provider.cloud?,
            codes_available: Whatsapp::Provider.cloud? || Whatsapp::Gateway.can_send?(r), codes: codes_today }
        end

        # What happened to the codes of the last 24 hours, so a phone that stopped sending shows here.
        def codes_today
          counts = WhatsappMessage.where(business_id: nil, kind: "authentication").where("created_at > ?", 24.hours.ago).group(:status).count
          { sent: counts.slice("sent", "delivered", "read").values.sum, waiting: counts["queued"].to_i, failed: counts["failed"].to_i, not_sent: counts["logged"].to_i }
        end
      end
    end
  end
end
