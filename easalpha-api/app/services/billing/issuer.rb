module Billing
  # Creates subscription invoices. Pakistan pays by JazzCash, EasyPaisa or bank with a reference; international through Paddle.
  module Issuer
    module_function

    def price_for(plan, cycle:, currency:, tills: 1)
      base = currency == "PKR" ? plan.price_pkr_minor : plan.price_usd_minor
      extra_till = currency == "PKR" ? 1_000_00 : 9_00
      monthly = base + extra_tills(plan, tills) * extra_till
      cycle == "yearly" ? monthly * 10 : monthly
    end

    # Tills beyond what the plan includes. A plan with no till limit (Business since 17 Oct 2026) includes every till,
    # so it never bills extra ones; a missing limit used to read as one till.
    def extra_tills(plan, tills)
      limit = plan.limits.key?("tills") ? plan.limits["tills"] : 1
      return 0 if limit.nil?
      [ tills.to_i - limit.to_i, 0 ].max
    end

    # The first line of an invoice says what it sells: the plan, the cycle and the tills. confirm! activates that.
    def issue!(business, plan:, cycle:, tills: 1, subscription: nil, due_on: Date.current + 7)
      currency = business.country == "PK" ? "PKR" : "USD"
      amount = price_for(plan, cycle: cycle, currency: currency, tills: tills)
      label = cycle == "yearly" ? "#{plan.name} yearly" : "#{plan.name} #{Date.current.strftime('%B %Y')}"
      sold = { plan_code: plan.code, cycle: cycle.to_s, tills: [ tills.to_i, 1 ].max }
      inv = Invoice.create!(business: business, subscription: subscription, amount_minor: amount, currency: currency, due_on: due_on, status: "open", period_label: label,
                            lines: [ { description: label, amount_minor: amount, **sold }, ({ description: "Extra tills x#{extra_tills(plan, tills)}", amount_minor: 0 } if extra_tills(plan, tills).positive?) ].compact)
      Lifecycle.notify_owners(business, "invoice_due", { business_name: business.name, number: inv.number, amount: amount / 100, due_on: due_on.to_s }, title: "Invoice #{inv.number} due #{due_on}", link: "/settings/billing")
      inv
    end

    def issue_period!(business, sub)
      issue!(business, plan: sub.plan, cycle: sub.billing_cycle, tills: sub.tills, subscription: sub)
    end

    # The invoice for the plan an owner chose in the Choose plan dialog. It replaces the invoices before it that
    # nobody paid or reported as paid (29 Dec 2026 review: they stayed open for good, and once the paid period ended
    # an old open invoice sent the business to grace and then read-only).
    def issue_choice!(business, subscription, plan:, cycle:, tills: 1)
      Invoice.transaction do
        void_open!(subscription)
        issue!(business, plan: plan, cycle: cycle, tills: tills, subscription: subscription)
      end
    end

    # An invoice the owner reported as paid is never voided here: that is money EasAlpha has to look for.
    def void_open!(subscription, except: nil)
      Invoice.where(subscription_id: subscription.id, status: "open").where.not(id: except&.id).find_each { |i| i.update!(status: "void") }
    end

    # 29 Dec 2026 review: this activated the plan and cycle the subscription held at the moment of confirming, which
    # was the owner's latest choice in the dialog, not what the invoice was issued and paid for: a yearly invoice paid
    # after a monthly one was issued gave one month, and a Starter invoice paid after Business was chosen gave
    # Business. A paid invoice could also be confirmed again (a second click, a second tab), which recorded the
    # payment twice and started the period again.
    def confirm!(invoice, by_super_admin: nil, provider_ref: nil)
      business = invoice.business
      invoice.with_lock do
        raise Api::Errors::Conflict.new("invoice.already_paid", "Invoice #{invoice.number} is already confirmed as paid.") if invoice.status == "paid"
        unless invoice.status.in?(%w[open reported])
          raise Api::Errors::Conflict.new("invoice.void", "Invoice #{invoice.number} was cancelled: the business chose a plan again after it, or paid another invoice. Confirm the invoice that is open for this business.")
        end
        invoice.update!(status: "paid", confirmed_at: Time.current, confirmed_by_super_admin_id: by_super_admin&.id, payment_reference: provider_ref || invoice.payment_reference)
        PaymentsReceived.record!(invoice)
        Lifecycle.activate!(business, **sold_by(invoice, business))
        # The invoices still open were the other choices for this period; left open they fall "overdue" when it ends.
        void_open!(invoice.subscription, except: invoice) if invoice.subscription
      end
      invoice
    end

    # A payment Paddle collected. One completed transaction pays one period, once: its id is kept with the payment
    # (payments_received), and the business's row is locked while that is checked, so the same transaction arriving
    # again, or twice at the same moment, changes nothing. Returns the subscription, or nil when it was already counted.
    def paddle_paid!(business, transaction_id:, plan:, cycle:, subscription_id: nil, amount_minor: 0)
      business.with_lock do
        next if PaymentsReceived.paddle?(business, transaction_id)
        sub = Lifecycle.activate!(business, plan: plan, cycle: cycle)
        sub.update!(provider: "paddle", provider_ref: subscription_id.presence || sub.provider_ref)
        PaymentsReceived.record_paddle!(business, transaction_id, amount_minor)
        void_open!(sub) # an invoice of ours still open for this period was the other way to pay it
        sub
      end
    end

    # What an invoice sells, from its first line. An invoice issued before 29 Dec 2026 names no plan there: for it
    # the subscription's plan, cycle and tills stand, as they did when it was issued.
    def sold_by(invoice, business)
      line = Array(invoice.lines).first.to_h
      sub = invoice.subscription
      plan = (line["plan_code"].present? && Plan.find_by(code: line["plan_code"])) || sub&.plan || business.plan || Plan.find_by!(code: "pro")
      cycle = line["cycle"].presence_in(%w[monthly yearly]) || sub&.billing_cycle || (invoice.period_label.to_s.include?("yearly") ? "yearly" : "monthly")
      { plan: plan, cycle: cycle, tills: line["tills"].presence&.to_i || sub&.tills || 1 }
    end
  end

  module PaymentsReceived
    module_function
    def record!(invoice)
      ActiveRecord::Base.connection.execute(ActiveRecord::Base.sanitize_sql_array([
        "INSERT INTO payments_received (id, business_id, invoice_id, amount_minor, method, reference, received_on, created_at, updated_at) VALUES (gen_random_uuid(), ?, ?, ?, ?, ?, ?, now(), now())",
        invoice.business_id, invoice.id, invoice.amount_minor, invoice.payment_method || "manual", invoice.payment_reference, Date.current
      ]))
    end

    # A payment Paddle collected, kept under Paddle's transaction id: there is no invoice of ours behind it.
    def record_paddle!(business, transaction_id, amount_minor)
      ActiveRecord::Base.connection.execute(ActiveRecord::Base.sanitize_sql_array([
        "INSERT INTO payments_received (id, business_id, amount_minor, method, reference, received_on, created_at, updated_at) VALUES (gen_random_uuid(), ?, ?, 'paddle', ?, ?, now(), now())",
        business.id, amount_minor.to_i, transaction_id, Date.current
      ]))
    end

    # Whether this Paddle transaction was already counted for the business.
    def paddle?(business, transaction_id)
      ActiveRecord::Base.connection.select_value(ActiveRecord::Base.sanitize_sql_array([
        "SELECT 1 FROM payments_received WHERE business_id = ? AND method = 'paddle' AND reference = ? LIMIT 1", business.id, transaction_id
      ])).present?
    end
  end
end
