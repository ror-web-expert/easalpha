module InventoryReports
  # Stock Ledger to the ARFAPOS spec (docs/ARFAPOS-ADMIN-SPEC-2026-12-23.md): every movement with the document it came
  # from, the staff member who moved it and the dish a sale deducted for. Filters are the spec's chips.
  module Ledger
    module_function

    GROUPS = {
      "received" => %w[receive opening], "transfers" => %w[transfer_in transfer_out], "sales" => %w[sale packaging], "sale_reversed" => %w[sale_return],
      "waste" => %w[waste], "adjustments" => %w[adjustment count], "production" => %w[production_in production_out], "supplier_returns" => %w[supplier_return]
    }.freeze

    # from/to are business days; who is a membership id; document_no a stock document number; q matches item, reason or SKU.
    def scope(branch:, from:, to:, section_id: nil, item_id: nil, who: nil, document_no: nil, q: nil, group: nil, kind: nil, transfers_once: false)
      s = StockLedgerEntry.where(branch_id: branch.id, business_day: from..to)
      s = s.where(stock_section_id: section_id) if section_id.present?
      s = s.where(stock_item_id: item_id) if item_id.present?
      s = s.where("punched_by_membership_id = :m OR completed_by_membership_id = :m", m: who) if who.present?
      s = s.where(kind: GROUPS[group]) if group.present? && GROUPS.key?(group)
      s = s.where(kind: kind) if kind.present?
      s = s.where.not(kind: "transfer_in") if transfers_once
      if document_no.present?
        # "TRF-000012", "trf 12" or a bare "12": numbers run per document kind, so a bare number matches every kind.
        prefix, number = document_no.to_s.strip.match(/\A([A-Za-z]*)[\s-]*0*(\d*)\z/)&.captures
        docs = StockDocument.where(branch_id: branch.id, number: number.to_i)
        docs = docs.where(kind: StockDocument::PREFIX.key(prefix.upcase)) if prefix.present?
        s = s.where(ref_table: "stock_documents", ref_id: docs.select(:id))
      end
      if q.present?
        pattern = ApplicationRecord.contains_pattern(q)
        s = s.joins(:stock_item).where("stock_items.name ILIKE :q OR stock_items.sku ILIKE :q OR stock_ledger_entries.reason ILIKE :q", q: pattern)
      end
      s
    end

    # The two spec cards: how many movements match and what the sales among them were worth (cost of what was sold,
    # net of sale reversals).
    def totals(scope)
      { movements: scope.count, sales_value_minor: -scope.where(kind: %w[sale packaging sale_return]).sum(:value_minor).to_i }
    end

    # Ledger rows with the spec's DOCUMENT, WHO and REASON / DISH / NOTE columns resolved in three queries, not per row.
    def serialize(entries)
      entries = entries.to_a
      docs = StockDocument.where(id: entries.select { |e| e.ref_table == "stock_documents" }.map(&:ref_id).compact.uniq).index_by(&:id)
      orders = Order.where(id: entries.select { |e| e.ref_table == "orders" }.map(&:ref_id).compact.uniq).index_by(&:id)
      dishes = OrderItem.where(id: entries.map(&:ref_line_id).compact.uniq).pluck(:id, :name_snapshot).to_h
      people = Membership.includes(:user).where(id: (entries.map(&:punched_by_membership_id) + entries.map(&:completed_by_membership_id)).compact.uniq).index_by(&:id)
      entries.map do |e|
        who = people[e.completed_by_membership_id] || people[e.punched_by_membership_id]
        document = if e.ref_table == "stock_documents" then docs[e.ref_id]&.label
        elsif e.ref_table == "orders" then orders[e.ref_id]&.label
        end
        StockSerializers.ledger_entry(e).merge(document_label: document, dish: e.ref_line_id && dishes[e.ref_line_id], who_name: who&.user&.name)
      end
    end
  end
end
