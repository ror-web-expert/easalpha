module InventoryReports
  # Waste & Adjustments to the ARFAPOS spec: stock thrown away, corrected or found by counts, as entries, by reason
  # and by item, with waste, adjusted down and adjusted up told apart.
  module Waste
    module_function

    KINDS = { "all" => %w[waste adjustment count], "waste" => %w[waste], "adjustments" => %w[adjustment count] }.freeze

    def fmt(x) = BigDecimal(x.to_s).to_s("F")

    # Food of orders refunded in full whose stock stayed out (owner's rule, 30 Dec 2026: a refund is for food that was
    # made). It left stock at the sale and its cost is in the cost of goods already, so it is listed apart and is in
    # neither the Waste card nor the entries: added there, the Profit and Loss would count the food twice. A refund is
    # on the day its last money went back.
    def refunded_food(branch:, from:, to:, section_id: nil, q: nil)
      last = Refund.where(branch_id: branch.id).group(:order_id).having("MAX(refunds.business_day) BETWEEN ? AND ?", from, to)
      orders = Order.where(branch_id: branch.id, status: "refunded", id: last.select(:order_id)).index_by(&:id)
      scope = StockLedgerEntry.where(ref_table: "orders", ref_id: orders.keys, kind: %w[sale packaging], reversed_by_entry_id: nil, reverses_entry_id: nil)
      scope = scope.where(stock_section_id: section_id) if section_id.present?
      refunds = Refund.where(order_id: orders.keys).order(:refunded_at).group_by(&:order_id).transform_values(&:last)
      rows = scope.includes(:stock_item).group_by(&:ref_id).map do |id, es|
        o, r = orders[id], refunds[id]
        { order_id: id, order: o.label, day_number: o.day_number, business_day: r.business_day, reason: r.reason, value_minor: -es.sum(&:value_minor),
          items: es.group_by { |e| e.stock_item.name }.map { |name, xs| { name: name, quantity: fmt(-xs.sum(&:quantity)) } } }
      end
      rows.select! { |r| [ r[:reason], r[:order], *r[:items].map { |i| i[:name] } ].any? { |t| t.to_s.downcase.include?(q.to_s.downcase) } } if q.present?
      rows.sort_by { |r| [ r[:business_day], r[:value_minor] ] }.reverse
    end

    def build(branch:, from:, to:, section_id: nil, kind: "all", q: nil)
      scope = StockLedgerEntry.where(branch_id: branch.id, kind: KINDS[kind] || KINDS["all"], business_day: from..to, reverses_entry_id: nil, reversed_by_entry_id: nil)
      scope = scope.where(stock_section_id: section_id) if section_id.present?
      scope = scope.joins(:stock_item).where("stock_items.name ILIKE :q OR stock_ledger_entries.reason ILIKE :q", q: ApplicationRecord.contains_pattern(q)) if q.present?
      entries = scope.includes(:stock_section, stock_item: :base_unit).order(occurred_at: :desc).to_a
      waste = entries.select { |e| e.kind == "waste" }
      adjustments = entries - waste
      cards = { waste_value_minor: -waste.sum(&:value_minor), adjusted_down_minor: -adjustments.select { |e| e.value_minor.negative? }.sum(&:value_minor),
                adjusted_up_minor: adjustments.select { |e| e.value_minor.positive? }.sum(&:value_minor), entries: entries.size }
      group = lambda do |by|
        entries.group_by { |e| by.call(e) }.map do |key, es|
          { key: key, entries: es.size, quantity: fmt(es.sum(&:quantity)), value_minor: es.sum(&:value_minor), waste_value_minor: es.select { |e| e.kind == "waste" }.sum(&:value_minor) }
        end.sort_by { |r| r[:value_minor] }
      end
      refunded = kind == "adjustments" ? [] : refunded_food(branch: branch, from: from, to: to, section_id: section_id, q: q)
      cards[:refunded_food_minor] = refunded.sum { |r| r[:value_minor] }
      { from: from, to: to, kind: kind, cards: cards, refunded_food: refunded, entries: InventoryReports::Ledger.serialize(entries.first(500)),
        by_reason: group.call(->(e) { e.reason.presence || e.kind.humanize }), by_item: group.call(->(e) { e.stock_item.name }) }
    end
  end
end
