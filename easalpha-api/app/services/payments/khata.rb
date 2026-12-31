module Payments
  # Money received from a customer against their account, or paid back to them.
  module Khata
    module_function

    # id: the till's own UUID for a payment taken offline, so a replay of the same record is a duplicate, never a second receipt.
    # received_on: the day the money came, when it is not today (a bank transfer seen later, or entered after
    # midnight); never in the future, never into a locked day, and only for someone who may adjust accounts.
    # internal: the system settling an account by an internal method (the payroll's salary deduction); nobody else
    # may pick one, since it moves no money.
    # check_reference (the screens' own payments, audit of 30 Dec 2026): money that came through a bank, card, wallet or
    # QR must name its reference, and a reference already on another receipt of the business is refused, since it is
    # most likely the same money entered twice. same_reference_ok: a manager allowed the second receipt.
    def receive!(customer, amount_minor:, method_code:, reference: nil, actor:, shift: nil, branch:, direction: "received", id: nil, received_on: nil, internal: false,
                 check_reference: false, same_reference_ok: false)
      raise Api::Errors::BadRequest.new("payment.amount", "Amount must be positive") unless amount_minor.positive?
      raise Api::Errors::Conflict.new("khata.walk_in", "The walk-in customer has no account") if customer.is_walk_in
      method = PaymentMethod.active.find_by!(code: method_code)
      raise Api::Errors::BadRequest.new("khata.method", "Choose a cash, card, wallet or bank method") if method.khata? || (method.internal? && !internal)
      reference = reference.to_s.strip.presence
      check_reference!(method, reference, same_reference_ok) if check_reference && direction == "received"
      day = dated(received_on, today: branch.business_day_for(Time.current), actor: actor)
      raise Api::Errors::Conflict.new("day.locked", "#{day} is locked. A manager must reopen it first.") if DayClose.locked?(branch.id, day)
      cp = nil
      Customer.transaction do
        customer.lock!
        delta = direction == "received" ? -amount_minor : amount_minor
        customer.update!(balance_minor: customer.balance_minor + delta)
        cp = CustomerPayment.create!(id: id || SecureRandom.uuid, customer: customer, branch_id: branch.id, direction: direction, amount_minor: amount_minor, payment_method: method, payment_account: method.payment_account,
                                     reference: reference, collected_by_membership_id: actor&.id, shift_id: shift&.id, business_day: day, received_at: Time.current)
        account = method.cash? && shift&.drawer_account ? shift.drawer_account : method.payment_account
        cp.update_column(:payment_account_id, account.id) if account
        account&.post!(kind: direction == "received" ? "customer_payment" : "customer_refund", amount_minor: direction == "received" ? amount_minor : -amount_minor,
                                      business_day: day, ref: cp, description: "#{direction == 'received' ? 'Khata payment from' : 'Paid to'} #{customer.name}", by: actor, shift_id: shift&.id, branch_id: branch.id)
        Finance::Journal.internal_receipt!(cp) if method.internal? # no money account: the journal only
        AuditLog.record(action: "create", record: cp, after: { customer: customer.name, amount_minor: amount_minor, direction: direction, method: method.code })
      end
      if direction == "received" && customer.phone.present? && customer.business.setting("whatsapp_balance_message", true) && Whatsapp::Account.auto_send_on_payment?(customer.business)
        Whatsapp::Sender.deliver(phone: customer.phone, template: "khata_payment_received", customer_id: customer.id,
                                 variables: { customer_name: customer.name, amount: amount_minor / 100, new_balance: customer.balance_minor / 100, business_name: customer.business.name })
      end
      cp
    end

    REFERENCE_KINDS = %w[bank card wallet qr].freeze

    def reference_needed?(method) = method.needs_reference || REFERENCE_KINDS.include?(method.kind)

    # The receipt of this business that already carries the reference, compared without case or outer spaces.
    def receipt_with_reference(reference)
      return nil if reference.blank?
      CustomerPayment.where(direction: "received").where("LOWER(TRIM(reference)) = ?", reference.strip.downcase).order(:received_at).first
    end

    def check_reference!(method, reference, same_reference_ok)
      return unless reference_needed?(method)
      raise Api::Errors::BadRequest.new("khata.reference_required", "Enter the reference number of the #{method.name} payment") if reference.blank?
      other = receipt_with_reference(reference)
      return if other.nil? || same_reference_ok
      raise Api::Errors::Conflict.new("khata.reference_used",
        "Reference #{reference} is already on receipt ##{other.number} of #{other.customer.name} (#{other.business_day.strftime('%-d %b %Y')}, Rs #{other.amount_minor / 100}). " \
        "If this is other money, a manager can allow it.",
        details: { receipt_number: other.number, customer_name: other.customer.name, business_day: other.business_day, amount_minor: other.amount_minor })
    end

    def dated(received_on, today:, actor:)
      return today if received_on.blank?
      on = begin
        Date.parse(received_on.to_s)
      rescue Date::Error
        raise Api::Errors::BadRequest.new("payment.date", "Dates must be YYYY-MM-DD")
      end
      raise Api::Errors::BadRequest.new("payment.date", "The date cannot be in the future") if on > today
      # Only someone who may adjust accounts dates money to another day: the default cashier holds customers.manage, so
      # that permission is not enough (QA 6 Nov 2026: a cashier backdated a payment a month).
      allowed = on == today || actor&.can?("khata.adjust")
      raise Api::Errors::Forbidden.new("permission.denied", "Dating a payment to another day needs khata.adjust") unless allowed
      on
    end
  end
end
