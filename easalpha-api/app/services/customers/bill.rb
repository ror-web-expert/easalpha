module Customers
  # A customer's bill for a period: what was owed before, every purchase on account with its items, payments,
  # adjustments, the amount due and the due date. Shared by the admin screen, the PDF, WhatsApp and the public link.
  module Bill
    module_function

    # statement: one already built for many customers at once (Ledger.statements). items: false leaves out the order
    # lines when only the totals are needed (a WhatsApp message; the PDF is built again when it is sent).
    def build(customer, from:, to:, due_on: nil, issued_on: nil, items: true, statement: nil)
      st = statement || Customers::Ledger.statement(customer, from: from, to: to, items: items)
      business = customer.business
      branch = Branch.active.order(is_main: :desc).first
      period_label = full_month?(from, to) ? from.strftime("%B %Y") : "#{from.strftime('%-d %b %Y')} to #{to.strftime('%-d %b %Y')}"
      st.merge(
        number: number(customer.khata_no, from, to),
        period_label: period_label,
        # What the account stands at now. An old bill keeps its closing balance, but what it asks for is today's debt
        # (khata audit of 30 Dec 2026, finding 06: a paid November bill still said "Please pay").
        balance_now_minor: customer.balance_minor,
        bill_date: issued_on || [ to, Date.current ].max,
        due_on: due_on,
        filename: filename(customer.khata_no, from, to),
        customer: { id: customer.id, name: customer.name, khata_no: customer.khata_no, member_no: customer.member_no, room: customer.room, phone: customer.phone,
                    guardian_name: customer.guardian_name, guardian_phone: customer.guardian_phone, company: customer.company, credit_limit_minor: customer.credit_limit_minor },
        business: { name: business.name, phone: business.phone, currency: business.currency, address: branch&.respond_to?(:address) ? branch&.address : nil,
                    footer: business.setting("pos.receipt.footer").presence }
      )
    end

    # A calendar month's bill keeps BILL-<khata>-<YYYYMM>; any other period carries both its days, so two bills in one
    # month (1 to 15 and 16 to 30) no longer share BILL-<khata>-<month of to>.
    def full_month?(from, to) = from == from.beginning_of_month && to == from.end_of_month
    def number(khata_no, from, to) = full_month?(from, to) ? "BILL-#{khata_no}-#{to.strftime('%Y%m')}" : "BILL-#{khata_no}-#{from.strftime('%Y%m%d')}-#{to.strftime('%Y%m%d')}"
    def filename(khata_no, from, to) = full_month?(from, to) ? "bill-#{khata_no}-#{to.strftime('%Y-%m')}.pdf" : "bill-#{khata_no}-#{from.iso8601}-to-#{to.iso8601}.pdf"

    # Default period: last calendar month, as of a business day.
    def last_month(today) = [ today.prev_month.beginning_of_month, today.prev_month.end_of_month ]

    def due_on_for(business, bill_date)
      days = business.setting("khata.monthly_bills.due_days").to_i
      days.positive? ? bill_date + days : nil
    end
  end
end
