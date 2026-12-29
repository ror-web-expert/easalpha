module Whatsapp
  # Thin facade over the WhatsApp provider. Without a provider that can send, messages are stored as "logged".
  module Sender
    module_function

    # A code proves who holds a phone, so it only ever travels through a sender EasAlpha itself controls: the Meta Cloud
    # API, or EasAlpha's own linked phone (super admin, Settings). Never through a business's linked phone. Whoever holds
    # that phone reads what it sends, so from 2 Dec 2026, when codes went through the phone of any business the number
    # was a member of or invited by, a business could add someone's number as staff, read that person's login code in
    # its own WhatsApp and sign in as them, into their other businesses too (29 Dec 2026 review).
    def send_otp(phone:, code:)
      deliver(phone: phone, template: "login_otp", variables: { code: code }, kind: "authentication", business: nil, counted: false)
    end

    # In production a code that cannot leave is not promised: the caller is told, whoever's number it is, so the answer
    # says nothing about who has an account. Elsewhere the answer carries the code (dev_code) and nothing has to be sent.
    def require_codes!(instead: "Sign in with your email and password")
      return unless Rails.env.production?
      return if Provider.platform_live?
      raise Api::Errors::Conflict.new("otp.unavailable", "Codes by WhatsApp are not available right now. #{instead}, or ask EasAlpha support.")
    end

    # wait: seconds before the message leaves (bulk sends are paced); live: the caller already knows whether the
    # provider can send, so a bulk send does not ask the gateway once for every customer.
    # enqueue: false leaves the hand-over to the queue to the caller, who has many messages to hand over at once (a campaign).
    def deliver(phone:, template:, variables: {}, kind: "utility", business: Current.business, customer_id: nil, counted: true, wait: nil, live: nil, enqueue: true)
      return nil if phone.blank?
      live = Provider.live?(business) if live.nil?
      attrs = { business_id: business&.id, to_phone: phone, template_name: template, variables: variables, kind: kind,
                customer_id: customer_id, status: live ? "queued" : "logged", counted_against_plan: counted }
      # A message of no business (a code) written while a business is signed in: Row-Level Security refuses the row there.
      msg = business ? WhatsappMessage.create!(attrs) : EasAlpha::Rls.as_platform { WhatsappMessage.create!(attrs) }
      enqueue(msg.id, wait) if live && enqueue
      msg
    end

    # The job is handed to the queue once the message is saved for good: at once with no transaction open, after the
    # commit inside one (a reservation deposit messages the customer from inside its transaction), never after a
    # rollback, when the message is gone too. Two reasons. A failed insert into the queue inside a transaction fails
    # that whole transaction in PostgreSQL, whatever is rescued here, so a queue fault would have failed the sale or
    # payment; now it is logged and the message stays "queued". And the queue's tables are in this database today
    # (no connects_to), where a job enqueued inside a transaction is saved with it; were the queue moved to its own
    # database (database.yml names one), such a job could run before the message was committed and find nothing.
    def enqueue(id, wait)
      ActiveRecord.after_all_transactions_commit do
        (wait.to_i.positive? ? WhatsappDeliveryJob.set(wait: wait.to_i.seconds) : WhatsappDeliveryJob).perform_later(id)
      rescue StandardError => e
        Rails.logger.error("[whatsapp] enqueue failed: #{e.message}")
      end
    end
  end
end
