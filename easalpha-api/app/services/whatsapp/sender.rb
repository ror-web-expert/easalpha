module Whatsapp
  # Thin facade over the WhatsApp provider. Without provider credentials messages are stored as "logged".
  module Sender
    module_function

    # A code goes by the Meta Cloud API when it is set up. Without it (2 Dec 2026: production has only phones linked by
    # QR code, and every invitation and login code was stored as "logged" and never sent) it goes through the linked
    # phone of a business the phone belongs to: the one inviting it, or one its holder is a member of.
    def send_otp(phone:, code:, businesses: [])
      via = Provider.cloud? ? nil : Array(businesses).compact.uniq.find { |b| Tenancy::Context.with(b) { Provider.live?(b) } }
      return deliver(phone: phone, template: "login_otp", variables: { code: code }, kind: "authentication", business: nil, counted: false) unless via
      Tenancy::Context.with(via) { deliver(phone: phone, template: "login_otp", variables: { code: code }, kind: "authentication", business: via, counted: false) }
    end

    # The businesses whose linked phone may carry a code to this phone: those its login belongs to, then those inviting it.
    def businesses_for(phone)
      user = User.find_by(phone: phone)
      ids = (user ? Membership.unscoped.where(user_id: user.id, status: "active").pluck(:business_id) : []) +
            StaffInvitation.waiting_for(:phone, phone).pluck(:business_id)
      Business.where(id: ids.uniq).to_a
    end

    def deliver(phone:, template:, variables: {}, kind: "utility", business: Current.business, customer_id: nil, counted: true)
      return nil if phone.blank?
      live = Provider.live?(business)
      msg = WhatsappMessage.create!(business_id: business&.id, to_phone: phone, template_name: template, variables: variables, kind: kind,
                                    customer_id: customer_id, status: live ? "queued" : "logged", counted_against_plan: counted)
      begin
        WhatsappDeliveryJob.perform_later(msg.id) if live
      rescue StandardError => e
        Rails.logger.error("[whatsapp] enqueue failed: #{e.message}")
      end
      msg
    end
  end
end
