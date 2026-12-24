module Suppliers
  # ARFAPOS Supplier Ledger (docs/ARFAPOS-ADMIN-SPEC-2026-12-23.md): every supplier's transactions in one list with
  # the cards Total Opening Balance, Total Purchases, Total Payments and Net Balance. Lines come from Ledger.entries
  # so each keeps its own supplier's running balance; the type and date filters narrow what is listed and what the
  # purchase and payment cards add up, the opening and net balances are the suppliers' standing figures.
  module LedgerReport
    module_function

    TYPES = %w[Opening Purchase Payment Return Adjustment].freeze

    def call(supplier_id: nil, type: nil, from: nil, to: nil)
      suppliers = Supplier.active.order(:name)
      suppliers = suppliers.where(id: supplier_id) if supplier_id.present?
      suppliers = suppliers.to_a
      rows = suppliers.flat_map do |s|
        Ledger.entries(s).each { |e| e[:supplier_id] = s.id; e[:supplier_name] = s.name }
      end
      rows = rows.select { |e| e[:type] == type } if type.present? && TYPES.include?(type)
      rows = rows.select { |e| day_of(e) >= from } if from
      rows = rows.select { |e| day_of(e) <= to } if to
      rows.sort_by! { |e| e[:at] }
      rows.reverse!
      {
        tiles: { opening_minor: suppliers.sum(&:opening_balance_minor),
                 purchases_minor: rows.select { |r| r[:kind] == "receipt" }.sum { |r| r[:amount_minor] },
                 payments_minor: rows.select { |r| r[:kind] == "payment" }.sum { |r| -r[:amount_minor] },
                 returns_minor: rows.select { |r| r[:kind] == "return" }.sum { |r| -r[:amount_minor] },
                 adjustments_minor: rows.select { |r| r[:kind] == "adjustment" }.sum { |r| r[:amount_minor] },
                 balance_minor: suppliers.sum(&:balance_minor), suppliers: suppliers.size },
        entries: rows
      }
    end

    def day_of(entry) = (entry[:business_day] || entry[:at].to_date).to_date
  end
end
