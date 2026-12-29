module Receipts
  # The receipt as data. The till renders it for 58 or 80 mm paper; the digital receipt uses the same structure.
  module Builder
    module_function

    def build(order, duplicate: false)
      business = order.business
      branch = order.branch
      receipt = Receipts::Branding.for(business, branch: branch) # the pos.receipt.* settings (S6)
      # Only a sale that carries tax is a tax document: an order with none (the Charge tax switch off) prints RECEIPT,
      # without the NTN / STRN / POS ID lines or a fiscal invoice (owner's report, 5 Dec 2026).
      taxed = Tax::Invoicer.taxed?(order)
      {
        receipt_number: order.receipt_number, day_number: order.display_number, duplicate: duplicate, printed_at: Time.current,
        business: { name: business.name, legal_name: business.legal_name, phone: business.phone, email: business.email, logo_key: business.logo_key, currency: business.currency },
        branch: { name: branch.name, address: branch.address, city: branch.city, phone: branch.phone, tax_registration: taxed ? branch.public_tax_registration : nil },
        header: receipt["header"], footer: receipt["footer"], language: receipt["language"] || "en", paper: receipt["paper"] || "80",
        order: { id: order.id, serial: order.serial, label: order.label, order_type: order.order_type, table: order.dining_table&.code, business_day: order.business_day,
                 placed_at: order.placed_at, paid_at: order.paid_at, cashier: Membership.unscoped.find_by(id: order.completed_by_membership_id || order.taken_by_membership_id)&.user&.name,
                 waiter: Membership.unscoped.find_by(id: order.waiter_membership_id)&.user&.name, # the waiter who served, beside the cashier who took the money
                 till: order.device&.name,
                 customer: order.customer && { name: order.customer.name, phone: order.customer.phone, khata_no: order.customer.khata_no }, guest_name: order.guest_name, notes: order.notes,
                 is_staff_meal: order.is_staff_meal, staff_meal_reason: order.staff_meal_reason },
        # unit ("kg") and label_price_minor let the receipt print a weighed line's weight and say a scale label set its amount.
        lines: order.active_items.map { |i| { name: i.name_snapshot, quantity: i.quantity.to_s("F"), unit: i.unit, unit_price_minor: i.unit_price_minor, label_price_minor: i.label_priced? ? i.label_price_minor : nil, modifiers: i.deal_choice_names.map { |n| { name: n, price_minor: 0 } } + i.modifiers.map { |m| { name: m.name_snapshot, price_minor: m.price_minor_snapshot } }, line_subtotal_minor: i.line_subtotal_minor, line_total_minor: i.line_total_minor, discount_minor: i.line_discount_minor, notes: i.notes } },
        totals: { subtotal_minor: order.subtotal_minor, discount_minor: order.discount_minor, service_charge_minor: order.service_charge_minor, tax_minor: order.tax_minor,
                  tax_lines: tax_lines(order), delivery_charge_minor: order.delivery_charge_minor, rounding_minor: order.rounding_minor, tip_minor: order.tip_minor, total_minor: order.total_minor, paid_minor: order.paid_minor, due_minor: order.due_minor },
        # method is the code (the till matches on it); method_name is what prints ("Bank transfer", not "Bank").
        payments: payments(order),
        refunds: order.refunds.includes(:payment_method, :customer).map { |r| refund_row(order, r) },
        khata: khata(order),
        tax_invoice: tax_invoice(order, branch, taxed),
        feedback_whatsapp: business.phone
      }
    end

    # A refund names the person whose account it credited only when that is not the order's own customer (a split
    # bill refunded to one sharer); an ordinary refund keeps the old shape.
    def refund_row(order, r)
      row = { method: r.payment_method.code, method_name: r.payment_method.name, amount_minor: r.amount_minor, reason: r.reason }
      row[:payer] = r.customer.name if r.customer && r.customer_id != order.customer_id
      row
    end

    # Each payment with, on a split bill, who paid it: a group order names a person on every part (five students, one
    # bill), so the receipt prints "Khata · Ali Rs 500" under each. An ordinary sale names nobody (the payer is the
    # order's customer, printed in the order facts).
    def payments(order)
      # In the order they were taken: unsorted, the database returned a split bill's payers in any order (seen 22 Dec 2026).
      rows = order.payments.where(status: "captured").order(:received_at, :created_at).includes(:payment_method, :customer, received_by: :user).to_a
      payers = rows.map(&:customer_id).compact.uniq
      split = payers.size > 1 || (payers.first.present? && payers.first != order.customer_id)
      rows.map do |p|
        { id: p.id, method: p.method_code, method_name: p.payment_method&.name, amount_minor: p.amount_minor, tendered_minor: p.tendered_minor, change_minor: p.change_minor, reference: p.reference,
          received_at: p.received_at, received_by: p.received_by&.user&.name, customer_id: p.customer_id,
          payer: split && p.customer ? { name: p.customer.name, khata_no: p.customer.khata_no } : nil }
      end
    end

    # An account sale: each account's balance just after this sale was put on it, from the ledger, so a reprint next
    # week still shows the balance as of the sale (it printed the balance at print time). Negative is in credit.
    # balance_minor is the order's customer's (or, on a group order no part of which is on the order's customer's
    # account, the first payer's); accounts lists every person whose account took a share, with their share and balance.
    def khata(order)
      # In the order they were taken, like the payments above: unsorted, a split bill listed its accounts in any order.
      charges = Payment.by_method_kind("khata").where(order_id: order.id, status: "captured").order(:received_at, :created_at).includes(:customer).to_a
      return nil if charges.empty?
      accounts = charges.group_by(&:customer).filter_map do |customer, rows|
        next if customer.nil?
        ids = rows.map(&:id)
        entries = Customers::Ledger.entries(customer, items: false)
        at = entries.rindex { |e| e[:kind] == "charge" && ids.include?(e[:ref]) }
        { customer_id: customer.id, name: customer.name, khata_no: customer.khata_no, amount_minor: rows.sum(&:amount_minor), balance_minor: at ? entries[at][:balance_minor] : customer.balance_minor }
      end
      return nil if accounts.empty?
      own = accounts.find { |a| a[:customer_id] == order.customer_id } || accounts.first
      { balance_minor: own[:balance_minor], accounts: accounts }
    end

    def tax_invoice(order, branch, taxed)
      return { number: nil, qr: nil, status: "not_taxed" } unless taxed
      inv = TaxInvoice.find_by(order_id: order.id)
      return { number: inv.invoice_number, qr: inv.qr_payload, status: inv.status, authority: inv.authority } if inv
      { number: nil, qr: nil, status: Tax::Invoicer.registered?(branch) ? "pending" : "not_registered" }
    end

    # Tax already inside the line prices (an inclusive rate): shown as "includes tax", never added to the total.
    def inclusive_tax_minor(order)
      order.active_items.select(&:tax_inclusive_snapshot).sum(&:line_tax_minor)
    end

    def tax_lines(order)
      order.active_items.group_by { |i| [ i.tax_rate_snapshot.to_f, i.tax_inclusive_snapshot ] }.map do |(rate, inclusive), items|
        { rate: rate, inclusive: inclusive, taxable_minor: items.sum { |i| i.line_subtotal_minor - i.line_discount_minor }, tax_minor: items.sum(&:line_tax_minor) }
      end.reject { |t| t[:rate].zero? }
    end
  end
end
